// Assinaturas: o cliente assina um plano (cadastro geral) que inclui serviços
// ilimitados ou com quantidade no mês. O mês é o do calendário da data do atendimento.
// Um serviço coberto entra no agendamento com preço 0 e marcado como
// assinatura (guardando o preço original), e conta no saldo do mês.
const { Op } = require("sequelize");
const { Assinatura, Agendamento, Cliente, Servico, Plano, Mensalidade } = require("../models");
const A = require("./agenda");

const primeiroDoMes = (dataISO) => `${String(dataISO).slice(0, 7)}-01`;
function ultimoDoMes(dataISO) {
  const [a, m] = String(dataISO).split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

// O que vem do plano (ou da própria assinatura, nas antigas sem plano)
const itensDa = (ass) => (ass?.Plano ? ass.Plano.itens : ass?.itens) || [];
const nomePlano = (ass) => ass?.Plano?.nome || ass?.plano || null;
const valorDa = (ass) => Number(ass?.valor ?? ass?.Plano?.valor ?? 0);
const diaDa = (ass) => Number(ass?.diaVencimento || ass?.Plano?.diaVencimento || 5);

// A assinatura vale nesta data?
function vigente(ass, dataISO) {
  if (!ass || !ass.ativa) return false;
  if (ass.inicio && dataISO < ass.inicio) return false;
  if (ass.fim && dataISO > ass.fim) return false;
  return true;
}

// Assinatura ativa do cliente (pelo id ou pelo telefone). null se não houver.
async function doCliente(negocioId, { clienteId, telefone } = {}) {
  let id = clienteId;
  if (!id) {
    const tels = A.variantesTelefone(telefone);
    if (!tels.length) return null;
    const c = await Cliente.findOne({ where: { negocioId, telefone: { [Op.in]: tels } }, order: [["id", "ASC"]] });
    if (!c) return null;
    id = c.id;
  }
  return Assinatura.findOne({ where: { negocioId, clienteId: id, ativa: true }, include: [{ model: Plano }], order: [["id", "DESC"]] });
}

// Quantas vezes cada serviço já foi usado pela assinatura no mês da data.
// Conta agendamentos não cancelados (falta conta: o horário foi reservado).
async function usoNoMes(negocioId, clienteId, dataISO, ignorarId) {
  const where = {
    negocioId,
    clienteId,
    data: { [Op.between]: [primeiroDoMes(dataISO), ultimoDoMes(dataISO)] },
    status: { [Op.ne]: "cancelado" },
  };
  if (ignorarId) where.id = { [Op.ne]: Number(ignorarId) };
  const uso = {};
  (await Agendamento.findAll({ where, attributes: ["servicos"] })).forEach((a) =>
    (a.servicos || []).forEach((s) => {
      if (s.assinatura) uso[s.servicoId] = (uso[s.servicoId] || 0) + 1;
    })
  );
  return uso;
}

// Marca os itens cobertos pela assinatura. Devolve { itens, cobertos, assinatura }.
async function aplicar(negocio, clienteId, itens, dataISO, ignorarId) {
  if (!negocio.usaAssinaturas || !clienteId || !dataISO) return { itens, cobertos: [], assinatura: null };
  const ass = await doCliente(negocio.id, { clienteId });
  if (!vigente(ass, dataISO)) return { itens, cobertos: [], assinatura: null };
  const uso = await usoNoMes(negocio.id, clienteId, dataISO, ignorarId);
  const cobertos = [];
  const novos = itens.map((it) => {
    const regra = itensDa(ass).find((r) => Number(r.servicoId) === Number(it.servicoId));
    if (!regra) return { ...it, assinatura: false };
    const usados = uso[it.servicoId] || 0;
    if (!regra.ilimitado && usados >= Number(regra.quantidade || 0)) return { ...it, assinatura: false };
    uso[it.servicoId] = usados + 1;
    cobertos.push(it.nome);
    return { ...it, preco: 0, precoOriginal: Number(it.preco), assinatura: true };
  });
  return { itens: novos, cobertos, assinatura: ass };
}

// Saldo do mês para mostrar na tela e no WhatsApp.
async function saldo(negocioId, ass, dataISO) {
  const data = dataISO || A.hojeISO();
  const uso = await usoNoMes(negocioId, ass.clienteId, data);
  const itens = itensDa(ass);
  const ids = itens.map((r) => Number(r.servicoId));
  const nomes = Object.fromEntries((await Servico.findAll({ where: { negocioId, id: ids } })).map((s) => [s.id, s.nome]));
  return itens.map((r) => {
    const usados = uso[r.servicoId] || 0;
    return {
      servicoId: Number(r.servicoId),
      nome: nomes[r.servicoId] || "Serviço removido",
      ilimitado: !!r.ilimitado,
      quantidade: r.ilimitado ? null : Number(r.quantidade || 0),
      usados,
      restantes: r.ilimitado ? null : Math.max(Number(r.quantidade || 0) - usados, 0),
    };
  });
}

function textoSaldo(linhas) {
  return linhas
    .map((l) => (l.ilimitado ? `• ${l.nome}: ilimitado (${l.usados} usado(s) no mês)` : `• ${l.nome}: ${l.restantes} de ${l.quantidade} restante(s) no mês`))
    .join("\n");
}

// Valida e limpa os itens vindos da tela.
async function limparItens(negocioId, itens) {
  const validos = new Set((await Servico.findAll({ where: { negocioId }, attributes: ["id"] })).map((s) => s.id));
  const vistos = new Set();
  const limpos = [];
  for (const r of Array.isArray(itens) ? itens : []) {
    const servicoId = Number(r?.servicoId);
    if (!validos.has(servicoId) || vistos.has(servicoId)) continue;
    vistos.add(servicoId);
    if (r.ilimitado) limpos.push({ servicoId, ilimitado: true });
    else {
      const quantidade = Math.floor(Number(r.quantidade));
      if (!(quantidade >= 1)) return { erro: "Informe a quantidade por mês de cada serviço (1 ou mais) ou marque como ilimitado." };
      limpos.push({ servicoId, quantidade });
    }
  }
  if (!limpos.length) return { erro: "Escolha pelo menos um serviço da assinatura." };
  return { itens: limpos };
}

// ------------------------------ Mensalidades ------------------------------

// Vencimento no mês: o dia do plano, ou o último dia em meses mais curtos
function vencimentoNoMes(competencia, dia) {
  const ultimo = Number(ultimoDoMes(`${competencia}-01`).slice(8));
  return `${competencia}-${String(Math.min(Math.max(Number(dia) || 1, 1), ultimo)).padStart(2, "0")}`;
}

// Garante uma mensalidade por assinatura ativa no mês e devolve todas as do mês.
// As já pagas nunca mudam; as pendentes acompanham valor e vencimento atuais e
// somem se a assinatura deixou de valer no mês.
async function mensalidadesDoMes(negocioId, competencia) {
  const ini = `${competencia}-01`;
  const fim = ultimoDoMes(ini);
  const assinaturas = await Assinatura.findAll({ where: { negocioId }, include: [{ model: Plano }] });
  const existentes = await Mensalidade.findAll({ where: { negocioId, competencia } });
  const porAss = Object.fromEntries(existentes.map((m) => [m.assinaturaId, m]));
  for (const a of assinaturas) {
    // Assinatura antiga sem plano nem valor próprio não tem mensalidade
    const temCobranca = !!a.planoId || (a.valor !== null && a.valor !== undefined);
    const valeNoMes = temCobranca && a.ativa && (!a.inicio || a.inicio <= fim) && (!a.fim || a.fim >= ini);
    const m = porAss[a.id];
    if (m?.pagoEm) continue;
    if (!valeNoMes) {
      if (m) await m.destroy();
      continue;
    }
    // No mês em que começou, a 1ª mensalidade vence no dia da adesão se o vencimento já passou
    let vencimento = vencimentoNoMes(competencia, diaDa(a));
    if (a.inicio && a.inicio > vencimento && a.inicio <= fim) vencimento = a.inicio;
    const dados = { valor: valorDa(a), vencimento };
    if (!m) await Mensalidade.create({ negocioId, assinaturaId: a.id, competencia, ...dados });
    else if (Number(m.valor) !== dados.valor || m.vencimento !== dados.vencimento) await m.update(dados);
  }
  return Mensalidade.findAll({
    where: { negocioId, competencia },
    include: [{ model: Assinatura, include: [{ model: Cliente, attributes: ["id", "nome", "telefone"] }, { model: Plano, attributes: ["id", "nome"] }] }],
    order: [["vencimento", "ASC"]],
  });
}

// Resumo de caixa do mês, como o dinheiro entra de verdade:
// - recebido: pela DATA DO PAGAMENTO (pagoEm), de qualquer competência
//   (pagou hoje a de dezembro? entra hoje);
// - a receber: o que ainda não foi pago, no dia do vencimento.
// Ex.: 5 assinantes de R$ 50 vencendo dia 5, 3 pagaram dia 27 →
//   dia 27: recebido R$ 150; dia 5: a receber R$ 100.
async function resumoCaixa(negocioId, competencia, lista) {
  const hoje = A.hojeISO();
  const ini = `${competencia}-01`;
  const fim = ultimoDoMes(ini);
  const pagas = await Mensalidade.findAll({ where: { negocioId, pagoEm: { [Op.between]: [ini, fim] } } });
  const dias = {};
  const dia = (d) => (dias[d] = dias[d] || { data: d, recebido: 0, pagas: 0, aReceber: 0, pendentes: 0, atrasado: 0 });
  const totais = { recebido: 0, pagas: 0, aReceber: 0, pendentes: 0, atrasado: 0, atrasadas: 0, assinaturasNoMes: lista.length, valorDoMes: 0 };
  pagas.forEach((m) => {
    const v = Number(m.valorPago ?? m.valor);
    totais.recebido = A.arred(totais.recebido + v);
    totais.pagas += 1;
    const d = dia(m.pagoEm);
    d.recebido = A.arred(d.recebido + v);
    d.pagas += 1;
  });
  lista.forEach((m) => {
    totais.valorDoMes = A.arred(totais.valorDoMes + Number(m.valor));
    if (m.pagoEm) return;
    const v = Number(m.valor);
    totais.aReceber = A.arred(totais.aReceber + v);
    totais.pendentes += 1;
    const d = dia(m.vencimento);
    d.aReceber = A.arred(d.aReceber + v);
    d.pendentes += 1;
    if (m.vencimento < hoje) {
      totais.atrasado = A.arred(totais.atrasado + v);
      totais.atrasadas += 1;
      d.atrasado = A.arred(d.atrasado + v);
    }
  });
  return { totais, porDia: Object.values(dias).sort((a, b) => a.data.localeCompare(b.data)) };
}

module.exports = {
  vigente, doCliente, usoNoMes, aplicar, saldo, textoSaldo, limparItens, primeiroDoMes, ultimoDoMes,
  itensDa, nomePlano, valorDa, diaDa, vencimentoNoMes, mensalidadesDoMes, resumoCaixa,
};
