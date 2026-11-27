// Assinaturas: serviços que o cliente já paga por mês, ilimitados ou com
// quantidade no mês. O mês é o do calendário da data do atendimento.
// Um serviço coberto entra no agendamento com preço 0 e marcado como
// assinatura (guardando o preço original), e conta no saldo do mês.
const { Op } = require("sequelize");
const { Assinatura, Agendamento, Cliente, Servico } = require("../models");
const A = require("./agenda");

const primeiroDoMes = (dataISO) => `${String(dataISO).slice(0, 7)}-01`;
function ultimoDoMes(dataISO) {
  const [a, m] = String(dataISO).split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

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
  return Assinatura.findOne({ where: { negocioId, clienteId: id, ativa: true }, order: [["id", "DESC"]] });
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
    const regra = (ass.itens || []).find((r) => Number(r.servicoId) === Number(it.servicoId));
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
  const ids = (ass.itens || []).map((r) => Number(r.servicoId));
  const nomes = Object.fromEntries((await Servico.findAll({ where: { negocioId, id: ids } })).map((s) => [s.id, s.nome]));
  return (ass.itens || []).map((r) => {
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

module.exports = { vigente, doCliente, usoNoMes, aplicar, saldo, textoSaldo, limparItens, primeiroDoMes, ultimoDoMes };
