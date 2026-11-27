const { Router } = require("express");
const { Op } = require("sequelize");
const { Servico, Cliente, Agendamento, Cupom, Profissional, ProfissionalServico, Bloqueio, Assinatura, Plano, Mensalidade } = require("../models");
const A = require("../utils/agenda");
const AG = require("../utils/agendamentos");
const S = require("../utils/assinaturas");
const { autenticar, somenteAdmin, escopoNegocio, permitir } = require("../middlewares/auth");
const authRoutes = require("./auth");
const adminRoutes = require("./admin");
const agenteRoutes = require("./agente");

const router = Router();

// Erros de regra de negócio viram 400 com a mensagem; o resto vai para o handler geral.
const tratar = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (e) {
    if (e instanceof AG.ErroAgenda) return res.status(e.status || 400).json({ error: e.message, ...e.extra });
    if (e.name === "SequelizeUniqueConstraintError") return res.status(400).json({ error: "Registro duplicado." });
    return next(e);
  }
};

// Rotas públicas / próprias
router.use("/auth", authRoutes);
router.use("/agente", agenteRoutes); // n8n (x-api-key)
router.use("/admin", autenticar, somenteAdmin, adminRoutes);

// Daqui para baixo: usuário logado, dentro de um negócio
router.use(autenticar, escopoNegocio);

const gestao = permitir("gestor");
const recepcao = permitir("gestor", "atendente");
const nid = (req) => req.negocio.id;
// Profissional logado só enxerga a própria agenda
const filtroProfissional = (req) => (req.usuario.papel === "profissional" ? { profissionalId: req.usuario.profissionalId } : {});

// ------------------------------ Negócio ------------------------------
router.get("/negocio", tratar(async (req, res) => res.json(req.negocio)));
router.put("/negocio", gestao, tratar(async (req, res) => {
  const b = req.body || {};
  const d = {};
  ["nome", "horarios", "passoMin", "descontosQuantidade", "descontoMaxAgente", "antecedenciaCancelamentoHoras", "nomeAtendente", "clienteEscolheProfissional", "observacoesAgente", "avisarClienteMudancas", "usaAssinaturas"].forEach((k) => {
    if (b[k] !== undefined) d[k] = b[k];
  });
  if (b.telefoneDono !== undefined) d.telefoneDono = A.somenteDigitos(b.telefoneDono) || null;
  // A instância do WhatsApp só o admin altera (ela liga o número ao negócio)
  if (b.instanciaWhatsapp !== undefined && req.usuario.papel === "admin") d.instanciaWhatsapp = String(b.instanciaWhatsapp || "").trim() || null;
  await req.negocio.update(d);
  res.json(req.negocio);
}));

// ---------------------------- Profissionais ----------------------------
const comServicos = { include: [{ model: ProfissionalServico, attributes: ["servicoId", "duracaoMin"] }] };

router.get("/profissionais", tratar(async (req, res) => {
  const where = { negocioId: nid(req) };
  if (req.query.ativos === "true") where.ativo = true;
  res.json(await Profissional.findAll({ where, ...comServicos, order: [["ordem", "ASC"], ["nome", "ASC"]] }));
}));

async function salvarServicosDoProfissional(req, prof, servicos) {
  if (!Array.isArray(servicos)) return;
  const validos = await Servico.findAll({ where: { negocioId: nid(req) }, attributes: ["id"] });
  const ids = new Set(validos.map((s) => s.id));
  await ProfissionalServico.destroy({ where: { profissionalId: prof.id } });
  const linhas = servicos
    .map((s) => (typeof s === "object" ? s : { servicoId: s }))
    .filter((s) => ids.has(Number(s.servicoId)))
    .map((s) => ({ profissionalId: prof.id, servicoId: Number(s.servicoId), duracaoMin: s.duracaoMin ? Number(s.duracaoMin) : null }));
  if (linhas.length) await ProfissionalServico.bulkCreate(linhas);
}

const camposProf = (b) => {
  const d = {};
  ["nome", "apelido", "cor", "ativo", "horarios", "ordem"].forEach((k) => {
    if (b[k] !== undefined) d[k] = b[k];
  });
  if (b.telefone !== undefined) d.telefone = A.somenteDigitos(b.telefone) || null;
  return d;
};

router.post("/profissionais", gestao, tratar(async (req, res) => {
  const d = camposProf(req.body || {});
  if (!d.nome) return res.status(400).json({ error: "Informe o nome do profissional." });
  const p = await Profissional.create({ ...d, negocioId: nid(req) });
  await salvarServicosDoProfissional(req, p, req.body?.servicos);
  res.status(201).json(await Profissional.findByPk(p.id, comServicos));
}));

router.put("/profissionais/:id", gestao, tratar(async (req, res) => {
  const p = await Profissional.findOne({ where: { id: req.params.id, negocioId: nid(req) } });
  if (!p) return res.status(404).json({ error: "Profissional não encontrado." });
  await p.update(camposProf(req.body || {}));
  await salvarServicosDoProfissional(req, p, req.body?.servicos);
  res.json(await Profissional.findByPk(p.id, comServicos));
}));

router.delete("/profissionais/:id", gestao, tratar(async (req, res) => {
  const p = await Profissional.findOne({ where: { id: req.params.id, negocioId: nid(req) } });
  if (!p) return res.status(404).json({ error: "Profissional não encontrado." });
  const futuros = await Agendamento.count({ where: { profissionalId: p.id, data: { [Op.gte]: A.hojeISO() }, status: { [Op.in]: ["agendado", "confirmado"] } } });
  if (futuros > 0) return res.status(400).json({ error: `${p.nome} tem ${futuros} agendamento(s) futuro(s). Remarque-os ou desative o profissional.` });
  const historico = await Agendamento.count({ where: { profissionalId: p.id } });
  if (historico > 0) {
    await p.update({ ativo: false });
    return res.json({ ok: true, desativado: true });
  }
  await ProfissionalServico.destroy({ where: { profissionalId: p.id } });
  await p.destroy();
  res.json({ ok: true });
}));

// ------------------------------ Serviços ------------------------------
router.get("/servicos", tratar(async (req, res) => {
  const where = { negocioId: nid(req) };
  if (req.query.ativos === "true") where.ativo = true;
  res.json(await Servico.findAll({ where, order: [["categoria", "ASC"], ["nome", "ASC"]] }));
}));
router.post("/servicos", gestao, tratar(async (req, res) => {
  const { nome, categoria, descricao, preco, duracaoMin, ativo, profissionais } = req.body || {};
  if (!nome || preco === undefined || !duracaoMin) return res.status(400).json({ error: "Nome, preço e duração são obrigatórios." });
  const s = await Servico.create({ negocioId: nid(req), nome, categoria, descricao, preco, duracaoMin, ativo: ativo !== false });
  // Opcional: já vincular a profissionais
  if (Array.isArray(profissionais) && profissionais.length) {
    const profs = await Profissional.findAll({ where: { negocioId: nid(req), id: profissionais.map(Number) } });
    await ProfissionalServico.bulkCreate(profs.map((p) => ({ profissionalId: p.id, servicoId: s.id })));
  }
  res.status(201).json(s);
}));
router.put("/servicos/:id", gestao, tratar(async (req, res) => {
  const s = await Servico.findOne({ where: { id: req.params.id, negocioId: nid(req) } });
  if (!s) return res.status(404).json({ error: "Serviço não encontrado." });
  const { negocioId, id, ...dados } = req.body || {};
  await s.update(dados);
  res.json(s);
}));
router.delete("/servicos/:id", gestao, tratar(async (req, res) => {
  const s = await Servico.findOne({ where: { id: req.params.id, negocioId: nid(req) } });
  if (!s) return res.status(404).json({ error: "Serviço não encontrado." });
  await ProfissionalServico.destroy({ where: { servicoId: s.id } });
  await s.destroy(); // agendamentos guardam uma cópia do serviço
  res.json({ ok: true });
}));

// ------------------------------ Cupons ------------------------------
router.get("/cupons", gestao, tratar(async (req, res) => res.json(await Cupom.findAll({ where: { negocioId: nid(req) }, order: [["codigo", "ASC"]] }))));
router.post("/cupons", gestao, tratar(async (req, res) => {
  const { codigo, descricao, percentual, ativo, validoAte } = req.body || {};
  if (!codigo || !percentual) return res.status(400).json({ error: "Código e percentual são obrigatórios." });
  res.status(201).json(await Cupom.create({ negocioId: nid(req), codigo: String(codigo).trim().toUpperCase(), descricao, percentual, ativo: ativo !== false, validoAte: validoAte || null }));
}));
router.put("/cupons/:id", gestao, tratar(async (req, res) => {
  const c = await Cupom.findOne({ where: { id: req.params.id, negocioId: nid(req) } });
  if (!c) return res.status(404).json({ error: "Cupom não encontrado." });
  const { negocioId, id, ...dados } = req.body || {};
  if (dados.codigo) dados.codigo = String(dados.codigo).trim().toUpperCase();
  if (dados.validoAte === "") dados.validoAte = null;
  await c.update(dados);
  res.json(c);
}));
router.delete("/cupons/:id", gestao, tratar(async (req, res) => {
  await Cupom.destroy({ where: { id: req.params.id, negocioId: nid(req) } });
  res.json({ ok: true });
}));

// -------------------- Bloqueios (feriados, folgas, férias) --------------------
router.get("/bloqueios", tratar(async (req, res) => {
  const where = { negocioId: nid(req) };
  if (req.query.futuros === "true") where.dataFim = { [Op.gte]: A.hojeISO() };
  res.json(await Bloqueio.findAll({ where, order: [["dataInicio", "ASC"]] }));
}));
router.post("/bloqueios", recepcao, tratar(async (req, res) => {
  const b = req.body || {};
  const dataInicio = A.normalizarData(b.dataInicio);
  const dataFim = A.normalizarData(b.dataFim) || dataInicio;
  if (!dataInicio) return res.status(400).json({ error: "Informe a data." });
  if (dataFim < dataInicio) return res.status(400).json({ error: "A data final é anterior à inicial." });
  const inicio = b.inicio ? A.normalizarHora(b.inicio) : null;
  const fim = b.fim ? A.normalizarHora(b.fim) : null;
  if ((inicio && !fim) || (!inicio && fim) || (inicio && fim && fim <= inicio)) return res.status(400).json({ error: "Informe início e fim válidos, ou deixe os dois vazios para o dia inteiro." });
  let profissionalId = b.profissionalId ? Number(b.profissionalId) : null;
  if (profissionalId && !(await Profissional.findOne({ where: { id: profissionalId, negocioId: nid(req) } }))) profissionalId = null;
  res.status(201).json(await Bloqueio.create({ negocioId: nid(req), profissionalId, dataInicio, dataFim, inicio, fim, motivo: b.motivo || null }));
}));
router.delete("/bloqueios/:id", recepcao, tratar(async (req, res) => {
  await Bloqueio.destroy({ where: { id: req.params.id, negocioId: nid(req) } });
  res.json({ ok: true });
}));

// ------------------------------ Clientes ----------------------------
router.get("/clientes", recepcao, tratar(async (req, res) => {
  const q = String(req.query.q || "").trim();
  const where = { negocioId: nid(req) };
  if (q) where[Op.or] = [{ nome: { [Op.iLike]: `%${q}%` } }, { telefone: { [Op.iLike]: `%${A.somenteDigitos(q) || q}%` } }];
  res.json(await Cliente.findAll({ where, order: [["nome", "ASC"]], limit: 50 }));
}));

// ----------------------------- Assinaturas ---------------------------
// Planos (cadastro geral), assinantes (cliente + plano) e mensalidades do mês.
const incluiAssinatura = { include: [{ model: Cliente, attributes: ["id", "nome", "telefone"] }, { model: Plano }] };
const comSaldo = async (req, ass, data) => ({
  ...ass.toJSON(),
  nomePlano: S.nomePlano(ass),
  valorMensal: S.valorDa(ass),
  vencimentoDia: S.diaDa(ass),
  saldo: await S.saldo(nid(req), ass, data),
});

// Planos
const dinheiroValido = (v) => {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? A.arred(n) : null;
};
async function dadosPlano(req, existente) {
  const b = req.body || {};
  const d = {};
  if (b.nome !== undefined) d.nome = String(b.nome || "").trim();
  if (!existente && !d.nome) throw new AG.ErroAgenda("Informe o nome do plano.");
  if (d.nome === "") throw new AG.ErroAgenda("Informe o nome do plano.");
  if (b.descricao !== undefined) d.descricao = String(b.descricao || "").trim() || null;
  if (b.valor !== undefined || !existente) {
    d.valor = dinheiroValido(b.valor);
    if (d.valor === null) throw new AG.ErroAgenda("Informe o valor da mensalidade.");
  }
  if (b.diaVencimento !== undefined || !existente) {
    d.diaVencimento = Math.floor(Number(b.diaVencimento));
    if (!(d.diaVencimento >= 1 && d.diaVencimento <= 31)) throw new AG.ErroAgenda("O dia de vencimento vai de 1 a 31.");
  }
  if (b.ativo !== undefined) d.ativo = !!b.ativo;
  if (b.itens !== undefined || !existente) {
    const r = await S.limparItens(nid(req), b.itens);
    if (r.erro) throw new AG.ErroAgenda(r.erro);
    d.itens = r.itens;
  }
  return d;
}
const resumoPlano = async (p) => {
  const ativas = await Assinatura.count({ where: { planoId: p.id, ativa: true } });
  return { ...p.toJSON(), assinantes: ativas, previstoMes: A.arred(ativas * Number(p.valor)) };
};
router.get("/planos", recepcao, tratar(async (req, res) => {
  const lista = await Plano.findAll({ where: { negocioId: nid(req) }, order: [["ativo", "DESC"], ["nome", "ASC"]] });
  res.json(await Promise.all(lista.map(resumoPlano)));
}));
router.post("/planos", gestao, tratar(async (req, res) => {
  const p = await Plano.create({ ...(await dadosPlano(req)), negocioId: nid(req) });
  res.status(201).json(await resumoPlano(p));
}));
router.put("/planos/:id", gestao, tratar(async (req, res) => {
  const p = await Plano.findOne({ where: { id: req.params.id, negocioId: nid(req) } });
  if (!p) return res.status(404).json({ error: "Plano não encontrado." });
  await p.update(await dadosPlano(req, p));
  res.json(await resumoPlano(p));
}));
router.delete("/planos/:id", gestao, tratar(async (req, res) => {
  const p = await Plano.findOne({ where: { id: req.params.id, negocioId: nid(req) } });
  if (!p) return res.status(404).json({ error: "Plano não encontrado." });
  // Com assinantes (mesmo antigos), só desativa: o histórico depende dele
  if (await Assinatura.count({ where: { planoId: p.id } })) {
    await p.update({ ativo: false });
    return res.json({ ok: true, desativado: true });
  }
  await p.destroy();
  res.json({ ok: true });
}));

// Assinantes
router.get("/assinaturas", recepcao, tratar(async (req, res) => {
  const where = { negocioId: nid(req) };
  if (req.query.ativas === "true") where.ativa = true;
  if (req.query.planoId) where.planoId = Number(req.query.planoId);
  const lista = await Assinatura.findAll({ where, ...incluiAssinatura, order: [["ativa", "DESC"], [Cliente, "nome", "ASC"]] });
  // Situação da mensalidade do mês atual de cada um
  const mes = A.hojeISO().slice(0, 7);
  const mens = Object.fromEntries((await S.mensalidadesDoMes(nid(req), mes)).map((m) => [m.assinaturaId, m]));
  res.json(
    await Promise.all(
      lista.map(async (a) => {
        const m = mens[a.id];
        return { ...(await comSaldo(req, a)), mensalidadeMes: m ? { id: m.id, vencimento: m.vencimento, valor: Number(m.valor), pagoEm: m.pagoEm } : null };
      })
    )
  );
}));

// Assinatura do cliente pelo telefone (usada no cadastro de agendamento)
router.get("/assinaturas/cliente", recepcao, tratar(async (req, res) => {
  if (!req.negocio.usaAssinaturas) return res.json(null);
  const ass = await S.doCliente(nid(req), { telefone: req.query.telefone });
  const data = A.normalizarData(req.query.data) || A.hojeISO();
  if (!ass) return res.json(null);
  res.json({ ...(await comSaldo(req, ass, data)), vigente: S.vigente(ass, data) });
}));

async function dadosAssinatura(req, existente) {
  const b = req.body || {};
  const d = {};
  if (b.observacoes !== undefined) d.observacoes = String(b.observacoes || "").trim() || null;
  if (b.ativa !== undefined) d.ativa = !!b.ativa;
  if (b.inicio !== undefined) d.inicio = A.normalizarData(b.inicio) || null;
  if (b.fim !== undefined) d.fim = A.normalizarData(b.fim) || null;
  const inicio = d.inicio !== undefined ? d.inicio : existente?.inicio;
  const fim = d.fim !== undefined ? d.fim : existente?.fim;
  if (inicio && fim && fim < inicio) throw new AG.ErroAgenda("A data de fim é anterior à de início.");
  // Plano: obrigatório para novas assinaturas
  if (b.planoId !== undefined || !existente) {
    const plano = b.planoId ? await Plano.findOne({ where: { id: b.planoId, negocioId: nid(req) } }) : null;
    if (!plano) throw new AG.ErroAgenda("Escolha o plano da assinatura.");
    d.planoId = plano.id;
  }
  // Valor e vencimento próprios (opcionais; vazio = os do plano)
  if (b.valor !== undefined) {
    if (b.valor === null || String(b.valor).trim() === "") d.valor = null;
    else if ((d.valor = dinheiroValido(b.valor)) === null) throw new AG.ErroAgenda("Valor da mensalidade inválido.");
  }
  if (b.diaVencimento !== undefined) {
    if (b.diaVencimento === null || String(b.diaVencimento).trim() === "") d.diaVencimento = null;
    else {
      d.diaVencimento = Math.floor(Number(b.diaVencimento));
      if (!(d.diaVencimento >= 1 && d.diaVencimento <= 31)) throw new AG.ErroAgenda("O dia de vencimento vai de 1 a 31.");
    }
  }
  // Cliente: escolhido da lista, ou nome + telefone (cria se não existir)
  if (!existente || b.clienteId !== undefined || b.telefone !== undefined) {
    let cliente = null;
    if (b.clienteId) cliente = await Cliente.findOne({ where: { id: b.clienteId, negocioId: nid(req) } });
    else if (A.somenteDigitos(b.telefone)) {
      if (!String(b.nome || "").trim()) throw new AG.ErroAgenda("Informe o nome do cliente.");
      cliente = await AG.garantirCliente(nid(req), String(b.nome).trim(), b.telefone);
    }
    if (!cliente) throw new AG.ErroAgenda("Informe o cliente (nome e telefone).");
    d.clienteId = cliente.id;
  }
  const clienteId = d.clienteId ?? existente?.clienteId;
  const ativa = d.ativa ?? existente?.ativa ?? true;
  if (ativa) {
    const outra = await Assinatura.findOne({ where: { negocioId: nid(req), clienteId, ativa: true, ...(existente ? { id: { [Op.ne]: existente.id } } : {}) } });
    if (outra) throw new AG.ErroAgenda("Este cliente já tem uma assinatura ativa. Edite a que existe ou desative-a antes.");
  }
  return d;
}

router.post("/assinaturas", recepcao, tratar(async (req, res) => {
  const d = await dadosAssinatura(req);
  const ass = await Assinatura.create({ ...d, negocioId: nid(req), inicio: d.inicio ?? A.hojeISO() });
  res.status(201).json(await comSaldo(req, await Assinatura.findByPk(ass.id, incluiAssinatura)));
}));
router.put("/assinaturas/:id", recepcao, tratar(async (req, res) => {
  const ass = await Assinatura.findOne({ where: { id: req.params.id, negocioId: nid(req) } });
  if (!ass) return res.status(404).json({ error: "Assinatura não encontrada." });
  await ass.update(await dadosAssinatura(req, ass));
  res.json(await comSaldo(req, await Assinatura.findByPk(ass.id, incluiAssinatura)));
}));
router.delete("/assinaturas/:id", recepcao, tratar(async (req, res) => {
  const ass = await Assinatura.findOne({ where: { id: req.params.id, negocioId: nid(req) } });
  if (!ass) return res.status(404).json({ error: "Assinatura não encontrada." });
  await Mensalidade.destroy({ where: { assinaturaId: ass.id } });
  await ass.destroy();
  res.json({ ok: true });
}));

// Mensalidades: geradas sozinhas no mês consultado; "dar baixa" registra o pagamento
const competenciaValida = (v) => (/^\d{4}-\d{2}$/.test(String(v || "")) ? String(v) : A.hojeISO().slice(0, 7));
router.get("/mensalidades", recepcao, tratar(async (req, res) => {
  const competencia = competenciaValida(req.query.mes);
  const lista = await S.mensalidadesDoMes(nid(req), competencia);
  res.json({ competencia, ...(await S.resumoCaixa(nid(req), competencia, lista)), mensalidades: lista });
}));
// Só os totais (para o Financeiro)
router.get("/mensalidades/resumo", recepcao, tratar(async (req, res) => {
  if (!req.negocio.usaAssinaturas) return res.json(null);
  const competencia = competenciaValida(req.query.mes);
  res.json({ competencia, ...(await S.resumoCaixa(nid(req), competencia, await S.mensalidadesDoMes(nid(req), competencia))) });
}));

const FORMAS = ["Pix", "Dinheiro", "Cartão de crédito", "Cartão de débito", "Transferência", "Outro"];
async function darBaixa(req, m, b) {
  const pagoEm = A.normalizarData(b.pagoEm) || A.hojeISO();
  const valorPago = b.valorPago === undefined || b.valorPago === "" || b.valorPago === null ? Number(m.valor) : dinheiroValido(b.valorPago);
  if (valorPago === null) throw new AG.ErroAgenda("Valor pago inválido.");
  const formaPagamento = FORMAS.includes(b.formaPagamento) ? b.formaPagamento : null;
  await m.update({ pagoEm, valorPago, formaPagamento, observacao: b.observacao ? String(b.observacao).slice(0, 200) : m.observacao });
}
router.post("/mensalidades/:id/baixa", recepcao, tratar(async (req, res) => {
  const m = await Mensalidade.findOne({ where: { id: req.params.id, negocioId: nid(req) } });
  if (!m) return res.status(404).json({ error: "Mensalidade não encontrada." });
  await darBaixa(req, m, req.body || {});
  res.json(m);
}));
// Baixa de várias de uma vez (ex.: todas do dia 5)
router.post("/mensalidades/baixa-lote", recepcao, tratar(async (req, res) => {
  const ids = (req.body?.ids || []).map(Number).filter(Boolean);
  if (!ids.length) return res.status(400).json({ error: "Escolha as mensalidades." });
  const lista = await Mensalidade.findAll({ where: { id: ids, negocioId: nid(req), pagoEm: null } });
  for (const m of lista) await darBaixa(req, m, { pagoEm: req.body?.pagoEm, formaPagamento: req.body?.formaPagamento });
  res.json({ ok: true, baixadas: lista.length });
}));
router.delete("/mensalidades/:id/baixa", recepcao, tratar(async (req, res) => {
  const m = await Mensalidade.findOne({ where: { id: req.params.id, negocioId: nid(req) } });
  if (!m) return res.status(404).json({ error: "Mensalidade não encontrada." });
  await m.update({ pagoEm: null, valorPago: null, formaPagamento: null });
  res.json(m);
}));

// ---------------------------- Agendamentos --------------------------
router.get("/agendamentos", tratar(async (req, res) => {
  const where = { negocioId: nid(req), ...filtroProfissional(req) };
  const de = A.normalizarData(req.query.de);
  const ate = A.normalizarData(req.query.ate);
  if (de && ate) where.data = { [Op.between]: [de, ate] };
  else if (de) where.data = { [Op.gte]: de };
  else if (ate) where.data = { [Op.lte]: ate };
  if (req.query.status) where.status = String(req.query.status).split(",");
  if (req.query.profissionalId && !where.profissionalId) where.profissionalId = Number(req.query.profissionalId);
  const q = String(req.query.q || "").trim();
  if (q) where[Op.or] = [{ clienteNome: { [Op.iLike]: `%${q}%` } }, { telefone: { [Op.iLike]: `%${A.somenteDigitos(q) || q}%` } }];
  res.json(await Agendamento.findAll({ where, order: [["data", "ASC"], ["inicio", "ASC"]] }));
}));
router.get("/agendamentos/:id", tratar(async (req, res) => {
  const ag = await Agendamento.findOne({ where: { id: req.params.id, negocioId: nid(req), ...filtroProfissional(req) } });
  if (!ag) return res.status(404).json({ error: "Agendamento não encontrado." });
  res.json(ag);
}));
router.post("/agendamentos", recepcao, tratar(async (req, res) => {
  // avisarCliente (padrão true): o cliente recebe a confirmação no WhatsApp
  const avisarCliente = req.body?.avisarCliente !== false;
  res.status(201).json(await AG.criar(req.negocio, { ...req.body, origem: "sistema", profissionalEscolhidoPeloCliente: !!req.body?.profissionalId }, { avisarCliente }));
}));
router.put("/agendamentos/:id", recepcao, tratar(async (req, res) => {
  res.json(await AG.alterar(req.negocio, req.params.id, req.body || {}, { avisarCliente: req.body?.avisarCliente !== false }));
}));
router.patch("/agendamentos/:id/status", tratar(async (req, res) => {
  const { status, motivoCancelamento } = req.body || {};
  const avisarCliente = req.body?.avisarCliente !== false;
  if (req.usuario.papel === "profissional") {
    const ag = await AG.buscar(req.negocio, req.params.id);
    if (ag.profissionalId !== req.usuario.profissionalId) return res.status(403).json({ error: "Este agendamento não é seu." });
    if (!["confirmado", "concluido", "faltou"].includes(status)) return res.status(403).json({ error: "Seu acesso não permite esta ação." });
  }
  if (status === "cancelado") return res.json(await AG.cancelar(req.negocio, req.params.id, motivoCancelamento, { avisarCliente }));
  res.json(await AG.alterar(req.negocio, req.params.id, { status }));
}));
router.delete("/agendamentos/:id", recepcao, tratar(async (req, res) => {
  await AG.remover(req.negocio, req.params.id, { avisarCliente: req.query.avisarCliente !== "false" });
  res.json({ ok: true });
}));

// ------------------------- Agenda / orçamento -----------------------
router.post("/agenda/orcamento", tratar(async (req, res) => {
  const { itens, erros } = await A.resolverServicos(nid(req), req.body?.servicos || []);
  if (erros.length) return res.status(400).json({ error: erros.join(" ") });
  let duracaoTotal;
  if (req.body?.profissionalId) {
    const p = A.acharProfissional(await A.profissionaisDoNegocio(nid(req)), req.body.profissionalId);
    duracaoTotal = p ? A.duracaoPara(p, itens) || undefined : undefined;
  }
  // Com telefone e data, já mostra o que a assinatura do cliente cobre
  let coberto = { itens, cobertos: [], assinatura: null };
  const data = A.normalizarData(req.body?.data);
  if (req.body?.usarAssinatura !== false && data && req.body?.telefone) {
    const cliente = await Cliente.findOne({ where: { negocioId: nid(req), telefone: { [Op.in]: A.variantesTelefone(req.body.telefone) } }, order: [["id", "ASC"]] });
    if (cliente) coberto = await S.aplicar(req.negocio, cliente.id, itens, data, req.body?.ignorarId);
  }
  const orc = await A.calcularOrcamento(req.negocio, coberto.itens, { ...(req.body || {}), duracaoTotal });
  res.json({ ...orc, assinatura: coberto.assinatura ? { plano: S.nomePlano(coberto.assinatura), cobertos: coberto.cobertos } : null });
}));

// GET /agenda/disponibilidade?data=&servicos=1,2&profissionalId=&ignorarId=
router.get("/agenda/disponibilidade", tratar(async (req, res) => {
  const data = A.normalizarData(req.query.data) || A.hojeISO();
  const ids = String(req.query.servicos || "").split(",").filter(Boolean);
  const { itens, erros } = await A.resolverServicos(nid(req), ids);
  if (erros.length) return res.status(400).json({ error: erros.join(" ") });
  if (!itens.length) return res.json({ data, horarios: [], porProfissional: [], aptos: [] });
  const disp = await A.disponibilidade(req.negocio, itens, data, {
    profissional: req.query.profissionalId || undefined,
    ignorarId: req.query.ignorarId || undefined,
  });
  res.json({ data, ...disp });
}));

// Visão do dia por profissional: janelas de trabalho, pausas, bloqueios e agendamentos
router.get("/agenda/dia", tratar(async (req, res) => {
  const data = A.normalizarData(req.query.data) || A.hojeISO();
  const whereProf = { negocioId: nid(req), ativo: true };
  if (req.usuario.papel === "profissional") whereProf.id = req.usuario.profissionalId;
  const profs = await Profissional.findAll({ where: whereProf, order: [["ordem", "ASC"], ["nome", "ASC"]] });
  const bloqueios = await A.bloqueiosDoDia(nid(req), data);
  const ags = await Agendamento.findAll({ where: { negocioId: nid(req), data, ...filtroProfissional(req) }, order: [["inicio", "ASC"]] });
  const dia = A.lerDia(req.negocio.horarios, A.diaSemana(data));
  res.json({
    data,
    negocio: dia ? { abre: dia.abre, fecha: dia.fecha, pausas: dia.pausas } : null,
    profissionais: profs.map((p) => {
      const j = A.janelaProfissional(req.negocio, p, data, bloqueios);
      return {
        id: p.id,
        nome: p.nome,
        cor: p.cor,
        trabalha: !!j,
        abre: j ? A.paraHora(j.abre) : null,
        fecha: j ? A.paraHora(j.fecha) : null,
        indisponivel: j ? j.ocupado.map(([a, b]) => ({ inicio: A.paraHora(a), fim: A.paraHora(b) })) : [],
        agendamentos: ags.filter((a) => a.profissionalId === p.id),
      };
    }),
    bloqueios,
  });
}));

router.get("/agenda/dia-texto", recepcao, tratar(async (req, res) => {
  const data = A.normalizarData(req.query.data) || A.hojeISO();
  res.json({ data, texto: await A.textoAgendaDoDia(req.negocio, data) });
}));

// ----------------------------- Relatórios ---------------------------
router.get("/relatorios/resumo", recepcao, tratar(async (req, res) => {
  const hoje = A.hojeISO();
  const de = A.normalizarData(req.query.de) || `${hoje.slice(0, 8)}01`;
  const fimMes = new Date(Date.UTC(Number(de.slice(0, 4)), Number(de.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const ate = A.normalizarData(req.query.ate) || fimMes;
  const base = { negocioId: nid(req) };
  if (req.query.profissionalId) base.profissionalId = Number(req.query.profissionalId);
  const ags = await Agendamento.findAll({ where: { ...base, data: { [Op.between]: [de, ate] } } });

  const vazio = () => ({ quantidade: 0, previsto: 0, realizado: 0, cancelado: 0, descontos: 0, minutos: 0 });
  const somar = (alvo, a) => {
    const total = Number(a.total);
    if (a.status === "cancelado" || a.status === "faltou") {
      alvo.cancelado = A.arred(alvo.cancelado + total);
      return;
    }
    alvo.quantidade += 1;
    alvo.previsto = A.arred(alvo.previsto + total);
    alvo.descontos = A.arred(alvo.descontos + Number(a.descontoValor));
    alvo.minutos += a.duracaoTotal;
    if (a.status === "concluido") alvo.realizado = A.arred(alvo.realizado + total);
  };

  const porDia = {};
  const porProfissional = {};
  const servicos = {};
  const totais = vazio();
  ags.forEach((a) => {
    porDia[a.data] = porDia[a.data] || { data: a.data, ...vazio() };
    somar(porDia[a.data], a);
    const pn = a.profissionalNome || "—";
    porProfissional[pn] = porProfissional[pn] || { nome: pn, ...vazio() };
    somar(porProfissional[pn], a);
    somar(totais, a);
    if (a.status !== "cancelado" && a.status !== "faltou") {
      a.servicos.forEach((s) => {
        servicos[s.nome] = servicos[s.nome] || { nome: s.nome, quantidade: 0, valor: 0 };
        servicos[s.nome].quantidade += 1;
        servicos[s.nome].valor = A.arred(servicos[s.nome].valor + Number(s.preco));
      });
    }
  });

  const inicioSemana = (() => {
    const d = new Date(`${hoje}T12:00:00-03:00`);
    const dia = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() - (dia - 1));
    return d.toISOString().slice(0, 10);
  })();
  const fimSemana = A.somarDias(inicioSemana, 6);
  const inicioMes = `${hoje.slice(0, 8)}01`;
  const fimMesAtual = new Date(Date.UTC(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const periodo = async (d1, d2) => {
    const alvo = vazio();
    (await Agendamento.findAll({ where: { ...base, data: { [Op.between]: [d1, d2] } } })).forEach((a) => somar(alvo, a));
    return { de: d1, ate: d2, ...alvo };
  };

  res.json({
    de,
    ate,
    totais,
    ticketMedio: totais.quantidade ? A.arred(totais.previsto / totais.quantidade) : 0,
    porDia: Object.values(porDia).sort((a, b) => a.data.localeCompare(b.data)),
    porProfissional: Object.values(porProfissional).sort((a, b) => b.previsto - a.previsto),
    servicosMaisVendidos: Object.values(servicos).sort((a, b) => b.quantidade - a.quantidade).slice(0, 10),
    hoje: await periodo(hoje, hoje),
    semana: await periodo(inicioSemana, fimSemana),
    mes: await periodo(inicioMes, fimMesAtual),
  });
}));

module.exports = router;