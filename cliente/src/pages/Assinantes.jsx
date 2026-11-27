import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../services/api";
import { useAuth } from "../auth";
import useCelular from "../useCelular";
import * as s from "../styles";
import { DIAS_CURTOS, MESES, dataBR, diaSemana, dinheiro, erroApi, hojeISO, telefoneTexto } from "../utils";

const FORMAS = ["Pix", "Dinheiro", "Cartão de crédito", "Cartão de débito", "Transferência", "Outro"];
const ABAS = [
  { id: "assinantes", rotulo: "Assinantes" },
  { id: "planos", rotulo: "Planos" },
  { id: "mensalidades", rotulo: "Mensalidades" },
];

const textoItem = (it, nomes) => `${nomes[it.servicoId] || "Serviço removido"} · ${it.ilimitado ? "ilimitado" : `${it.quantidade}x/mês`}`;
const somarMes = (mes, n) => {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const nomeMes = (mes) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;

// Situação da mensalidade (paga, a vencer ou atrasada)
function situacaoMensalidade(m) {
  if (!m) return null;
  if (m.pagoEm) return { texto: `Paga em ${dataBR(m.pagoEm).slice(0, 5)}`, chip: s.chip("#0F2A1A", "#6FD69A") };
  if (m.vencimento < hojeISO()) return { texto: `Atrasada desde ${dataBR(m.vencimento).slice(0, 5)}`, chip: s.chip("#2E1212", "#F28B8B") };
  return { texto: `Vence ${dataBR(m.vencimento).slice(0, 5)}`, chip: s.chip("#132A3A", "#7CC4F0") };
}

// Assinaturas: planos (cadastro geral), quem assina cada plano e as mensalidades do mês.
export default function Assinantes() {
  const { podeGerir } = useAuth();
  const [params, setParams] = useSearchParams();
  const aba = ABAS.some((a) => a.id === params.get("aba")) ? params.get("aba") : "assinantes";
  const irPara = (id) => setParams(id === "assinantes" ? {} : { aba: id }, { replace: true });

  const [planos, setPlanos] = useState([]);
  const [servicos, setServicos] = useState([]);
  const [sucesso, setSucesso] = useState("");
  const [erro, setErro] = useState("");
  const [formAssinante, setFormAssinante] = useState(null);
  const [formPlano, setFormPlano] = useState(null);
  const [versao, setVersao] = useState(0); // recarrega as abas depois de salvar

  const carregarPlanos = useCallback(() => {
    api.get("/planos").then((r) => setPlanos(r.data || [])).catch((e) => setErro(erroApi(e, "Não foi possível carregar os planos.")));
  }, []);
  useEffect(() => {
    carregarPlanos();
    api.get("/servicos").then((r) => setServicos(r.data || [])).catch(() => {});
  }, [carregarPlanos, versao]);
  useEffect(() => {
    if (!sucesso) return undefined;
    const t = setTimeout(() => setSucesso(""), 4000);
    return () => clearTimeout(t);
  }, [sucesso]);

  const nomesServicos = useMemo(() => Object.fromEntries(servicos.map((x) => [x.id, x.nome])), [servicos]);
  const salvo = (msg) => {
    setFormAssinante(null);
    setFormPlano(null);
    setErro("");
    setSucesso(msg);
    setVersao((v) => v + 1);
  };
  const novoAssinante = (planoId) => {
    setErro("");
    setFormAssinante({ nome: "", telefone: "", planoId: String(planoId || planos.find((p) => p.ativo)?.id || ""), inicio: hojeISO(), fim: "", valor: "", diaVencimento: "", ativa: true, observacoes: "" });
  };

  const semPlanos = planos.length === 0;

  return (
    <div style={s.page}>
      <div style={s.headerRow}>
        <div>
          <h1 style={s.title}>Assinaturas</h1>
          <p style={s.subtitle}>Planos, quem assina e as mensalidades de cada mês.</p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {podeGerir && aba === "planos" && (
            <button style={s.btnPrimary} onClick={() => { setErro(""); setFormPlano({ nome: "", descricao: "", valor: "", diaVencimento: 5, itens: [], ativo: true }); }}>+ Novo plano</button>
          )}
          {aba !== "planos" && !semPlanos && <button style={s.btnPrimary} onClick={() => novoAssinante()}>+ Novo assinante</button>}
        </div>
      </div>

      <div role="tablist" style={{ display: "flex", gap: 6, marginBottom: 16, background: "#0A0D11", border: "1px solid #1C2027", borderRadius: 12, padding: 4, width: "fit-content", maxWidth: "100%" }}>
        {ABAS.map((a) => (
          <button
            key={a.id}
            role="tab"
            aria-selected={aba === a.id}
            type="button"
            onClick={() => irPara(a.id)}
            style={{ border: "none", borderRadius: 9, padding: "9px 16px", fontWeight: 700, fontSize: 14, cursor: "pointer", background: aba === a.id ? "#0F2B24" : "transparent", color: aba === a.id ? "#7CE0C4" : "#9AA0AA" }}
          >
            {a.rotulo}
          </button>
        ))}
      </div>

      {sucesso && <div style={s.successBox}>{sucesso}</div>}
      {erro && !formAssinante && !formPlano && <div style={s.errorBox}>{erro}</div>}

      {semPlanos && aba !== "planos" && (
        <div style={{ ...s.card, marginBottom: 16, borderColor: "#1F5A4A" }}>
          <strong>Comece cadastrando os planos</strong>
          <p style={{ fontSize: 13.5, color: "#9AA0AA", margin: "6px 0 12px" }}>
            Um plano diz o que a assinatura inclui (serviço ilimitado ou X vezes por mês), quanto custa e em que dia vence. Depois é só escolher o contato e o plano.
          </p>
          {podeGerir ? (
            <button style={s.btnSecondary} onClick={() => irPara("planos")}>Ir para Planos</button>
          ) : (
            <span style={{ fontSize: 13, color: "#6E7482" }}>Peça ao gestor para cadastrar os planos.</span>
          )}
        </div>
      )}

      {aba === "assinantes" && <AbaAssinantes versao={versao} planos={planos} onEditar={setFormAssinante} onErro={setErro} onSalvo={salvo} />}
      {aba === "planos" && (
        <AbaPlanos
          planos={planos}
          nomesServicos={nomesServicos}
          podeGerir={podeGerir}
          onEditar={(p) => { setErro(""); setFormPlano({ ...p, valor: String(Number(p.valor)).replace(".", ","), itens: (p.itens || []).map((i) => ({ ...i, quantidade: i.quantidade || "" })) }); }}
          onNovoAssinante={novoAssinante}
          onErro={setErro}
          onSalvo={salvo}
        />
      )}
      {aba === "mensalidades" && <AbaMensalidades versao={versao} onErro={setErro} onSalvo={salvo} />}

      {formPlano && <FormPlano form={formPlano} setForm={setFormPlano} servicos={servicos} erro={erro} setErro={setErro} onSalvo={salvo} />}
      {formAssinante && <FormAssinante form={formAssinante} setForm={setFormAssinante} planos={planos} nomesServicos={nomesServicos} erro={erro} setErro={setErro} onSalvo={salvo} />}
    </div>
  );
}

// ------------------------------- Assinantes -------------------------------
function AbaAssinantes({ versao, planos, onEditar, onErro, onSalvo }) {
  const [lista, setLista] = useState([]);
  const [busca, setBusca] = useState("");
  const [soAtivas, setSoAtivas] = useState(true);
  const [plano, setPlano] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [baixa, setBaixa] = useState(null);

  useEffect(() => {
    setCarregando(true);
    api
      .get("/assinaturas")
      .then((r) => setLista(r.data || []))
      .catch((e) => onErro(erroApi(e, "Não foi possível carregar os assinantes.")))
      .finally(() => setCarregando(false));
  }, [versao]); // eslint-disable-line react-hooks/exhaustive-deps

  const termo = busca.trim().toLowerCase();
  const digitos = busca.replace(/\D/g, "");
  const filtradas = lista.filter((a) => {
    if (soAtivas && !a.ativa) return false;
    if (plano && String(a.planoId) !== plano) return false;
    if (!termo) return true;
    return `${a.Cliente?.nome || ""} ${a.nomePlano || ""}`.toLowerCase().includes(termo) || (digitos && String(a.Cliente?.telefone || "").includes(digitos));
  });

  const alternar = async (a) => {
    try {
      await api.put(`/assinaturas/${a.id}`, { ativa: !a.ativa });
      onSalvo(a.ativa ? "Assinatura desativada." : "Assinatura reativada.");
    } catch (e) {
      onErro(erroApi(e, "Não foi possível alterar a assinatura."));
    }
  };
  const excluir = async (a) => {
    if (!window.confirm(`Excluir a assinatura de ${a.Cliente?.nome}? As mensalidades dela também saem. Os agendamentos já feitos não mudam.`)) return;
    try {
      await api.delete(`/assinaturas/${a.id}`);
      onSalvo("Assinatura excluída.");
    } catch (e) {
      onErro(erroApi(e, "Não foi possível excluir."));
    }
  };
  const editar = (a) =>
    onEditar({
      id: a.id,
      nome: a.Cliente?.nome || "",
      telefone: a.Cliente?.telefone || "",
      planoId: a.planoId ? String(a.planoId) : "",
      inicio: a.inicio || "",
      fim: a.fim || "",
      valor: a.valor !== null && a.valor !== undefined ? String(Number(a.valor)).replace(".", ",") : "",
      diaVencimento: a.diaVencimento || "",
      ativa: a.ativa,
      observacoes: a.observacoes || "",
    });

  const ativas = lista.filter((a) => a.ativa);
  const totalMes = ativas.reduce((t, a) => t + Number(a.valorMensal || 0), 0);

  return (
    <>
      <div style={{ ...s.card, marginBottom: 16, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div style={{ flex: "1 1 220px" }}>
          <label style={s.label}>Buscar</label>
          <input style={s.input} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, telefone ou plano..." />
        </div>
        <div style={{ flex: "1 1 180px" }}>
          <label style={s.label}>Plano</label>
          <select style={s.input} value={plano} onChange={(e) => setPlano(e.target.value)}>
            <option value="">Todos</option>
            {planos.map((p) => (
              <option key={p.id} value={p.id}>{p.nome}</option>
            ))}
          </select>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, cursor: "pointer", height: 42 }}>
          <input type="checkbox" checked={soAtivas} onChange={(e) => setSoAtivas(e.target.checked)} style={{ accentColor: s.OURO }} />
          Só ativas
        </label>
      </div>
      <p style={{ fontSize: 13, color: "#9AA0AA", margin: "-4px 0 14px" }}>
        {ativas.length} assinatura(s) ativa(s) · {dinheiro(totalMes)} por mês em mensalidades
      </p>

      {!carregando && filtradas.length === 0 && (
        <div style={{ ...s.card, textAlign: "center", color: "#9AA0AA", padding: 32 }}>
          {lista.length ? "Nenhuma assinatura com esse filtro." : "Nenhum assinante ainda. Use “+ Novo assinante”: escolha o contato e o plano."}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 320px), 1fr))", gap: 16 }}>
        {filtradas.map((a) => {
          const sit = a.ativa ? situacaoMensalidade(a.mensalidadeMes) : { texto: "Inativa", chip: s.chip("#1F2127", "#9AA0AA") };
          return (
            <div key={a.id} style={{ ...s.card, display: "flex", flexDirection: "column", gap: 10, opacity: a.ativa ? 1 : 0.7 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 16, overflowWrap: "anywhere" }}>{a.Cliente?.nome}</div>
                  <div style={{ fontSize: 13, color: "#9AA0AA" }}>{telefoneTexto(a.Cliente?.telefone)}</div>
                </div>
                {sit && <span style={sit.chip}>{sit.texto}</span>}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline", fontSize: 13.5 }}>
                <strong style={{ color: "#7CE0C4" }}>{a.nomePlano || "Sem plano"}</strong>
                <span style={{ color: "#D4D8DD", whiteSpace: "nowrap" }}>
                  {dinheiro(a.valorMensal)} · dia {a.vencimentoDia}
                </span>
              </div>
              {!a.planoId && <div style={{ fontSize: 12.5, color: "#F0B060" }}>Assinatura antiga sem plano: edite e escolha um plano.</div>}
              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "#6E7482", textTransform: "uppercase", letterSpacing: "0.06em" }}>Uso neste mês</div>
                {(a.saldo || []).map((l) => (
                  <div key={l.servicoId}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13.5 }}>
                      <span>{l.nome}</span>
                      <span style={{ color: l.ilimitado ? "#7CE0C4" : l.restantes === 0 ? "#F28B8B" : "#D4D8DD", whiteSpace: "nowrap", fontFamily: s.FONTE_DADO, fontSize: 12.5 }}>
                        {l.ilimitado ? `ilimitado · ${l.usados} usado(s)` : `${l.usados} de ${l.quantidade}`}
                      </span>
                    </div>
                    {!l.ilimitado && (
                      <div style={{ height: 5, borderRadius: 9, background: "#1C2027", marginTop: 5, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${Math.min(100, (l.usados / Math.max(l.quantidade, 1)) * 100)}%`, background: l.restantes === 0 ? "#F28B8B" : s.OURO }} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {a.observacoes && <div style={{ fontSize: 12.5, color: "#9AA0AA", borderTop: "1px solid #1C2027", paddingTop: 8 }}>{a.observacoes}</div>}
              <div className="acoes-agendamento" style={{ display: "flex", gap: 16, marginTop: "auto", paddingTop: 4, flexWrap: "wrap" }}>
                {a.ativa && a.mensalidadeMes && !a.mensalidadeMes.pagoEm && (
                  <button style={{ ...s.linkBtn, color: "#6FD69A" }} onClick={() => setBaixa({ ids: [a.mensalidadeMes.id], valor: a.mensalidadeMes.valor, nome: a.Cliente?.nome })}>Dar baixa</button>
                )}
                <button style={s.linkBtn} onClick={() => editar(a)}>Editar</button>
                <button style={s.linkBtn} onClick={() => alternar(a)}>{a.ativa ? "Desativar" : "Reativar"}</button>
                <button style={{ ...s.linkBtn, color: "#F28B8B" }} onClick={() => excluir(a)}>Excluir</button>
              </div>
            </div>
          );
        })}
      </div>

      {baixa && <BaixaModal {...baixa} onClose={() => setBaixa(null)} onFeito={(msg) => { setBaixa(null); onSalvo(msg); }} />}
    </>
  );
}

// --------------------------------- Planos ---------------------------------
function AbaPlanos({ planos, nomesServicos, podeGerir, onEditar, onNovoAssinante, onErro, onSalvo }) {
  const excluir = async (p) => {
    if (!window.confirm(p.assinantes ? `O plano "${p.nome}" tem assinantes. Ele será desativado (não aceita novos assinantes). Continuar?` : `Excluir o plano "${p.nome}"?`)) return;
    try {
      const r = await api.delete(`/planos/${p.id}`);
      onSalvo(r.data?.desativado ? "Plano desativado." : "Plano excluído.");
    } catch (e) {
      onErro(erroApi(e, "Não foi possível excluir o plano."));
    }
  };
  const reativar = async (p) => {
    try {
      await api.put(`/planos/${p.id}`, { ativo: true });
      onSalvo("Plano reativado.");
    } catch (e) {
      onErro(erroApi(e, "Não foi possível reativar."));
    }
  };

  if (!planos.length) {
    return (
      <div style={{ ...s.card, textAlign: "center", color: "#9AA0AA", padding: 32 }}>
        Nenhum plano ainda.{podeGerir ? " Use “+ Novo plano” para cadastrar o primeiro." : ""}
      </div>
    );
  }
  const previsto = planos.filter((p) => p.ativo).reduce((t, p) => t + Number(p.previstoMes || 0), 0);
  return (
    <>
      <p style={{ fontSize: 13, color: "#9AA0AA", margin: "-4px 0 14px" }}>Com os assinantes de hoje, os planos somam {dinheiro(previsto)} por mês.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))", gap: 16 }}>
        {planos.map((p) => (
          <div key={p.id} style={{ ...s.card, display: "flex", flexDirection: "column", gap: 10, opacity: p.ativo ? 1 : 0.65, borderTop: `3px solid ${p.ativo ? s.OURO : "#3A4049"}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 17, overflowWrap: "anywhere" }}>{p.nome}</div>
                {p.descricao && <div style={{ fontSize: 12.5, color: "#9AA0AA", marginTop: 2 }}>{p.descricao}</div>}
              </div>
              {!p.ativo && <span style={s.chip("#1F2127", "#9AA0AA")}>Inativo</span>}
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 24, fontWeight: 800, color: "#E7E9EC" }}>{dinheiro(p.valor)}</span>
              <span style={{ fontSize: 13, color: "#9AA0AA" }}>por mês · vence dia {p.diaVencimento}</span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {(p.itens || []).map((it) => (
                <span key={it.servicoId} style={s.chip("#0F2B24", "#7CE0C4")}>{textoItem(it, nomesServicos)}</span>
              ))}
            </div>
            <div style={{ fontSize: 13, color: "#D4D8DD", borderTop: "1px solid #1C2027", paddingTop: 8 }}>
              {p.assinantes} assinante(s) · {dinheiro(p.previstoMes)} por mês
            </div>
            <div className="acoes-agendamento" style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: "auto" }}>
              {p.ativo && <button style={{ ...s.linkBtn, color: "#6FD69A" }} onClick={() => onNovoAssinante(p.id)}>+ Assinante</button>}
              {podeGerir && <button style={s.linkBtn} onClick={() => onEditar(p)}>Editar</button>}
              {podeGerir && (p.ativo ? <button style={{ ...s.linkBtn, color: "#F28B8B" }} onClick={() => excluir(p)}>Excluir</button> : <button style={s.linkBtn} onClick={() => reativar(p)}>Reativar</button>)}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ------------------------------ Mensalidades ------------------------------
function AbaMensalidades({ versao, onErro, onSalvo }) {
  const [mes, setMes] = useState(hojeISO().slice(0, 7));
  const [dados, setDados] = useState(null);
  const [filtro, setFiltro] = useState("aberto");
  const [baixa, setBaixa] = useState(null);
  const celular = useCelular();
  const hoje = hojeISO();

  const carregar = useCallback(() => {
    api
      .get("/mensalidades", { params: { mes } })
      .then((r) => setDados(r.data))
      .catch((e) => onErro(erroApi(e, "Não foi possível carregar as mensalidades.")));
  }, [mes]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setDados(null);
    carregar();
  }, [carregar, versao]);

  const desfazer = async (m) => {
    if (!window.confirm(`Desfazer a baixa de ${m.Assinatura?.Cliente?.nome}? A mensalidade volta a ficar em aberto.`)) return;
    try {
      await api.delete(`/mensalidades/${m.id}/baixa`);
      onSalvo("Baixa desfeita.");
    } catch (e) {
      onErro(erroApi(e, "Não foi possível desfazer."));
    }
  };

  const lista = (dados?.mensalidades || []).filter((m) => (filtro === "aberto" ? !m.pagoEm : filtro === "pagas" ? !!m.pagoEm : true));
  const t = dados?.totais;
  const pendentesDoDia = (data) => (dados?.mensalidades || []).filter((m) => !m.pagoEm && m.vencimento === data);

  return (
    <>
      <div style={{ ...s.card, marginBottom: 16, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button style={{ ...s.btnSecondary, padding: "10px 14px" }} onClick={() => setMes(somarMes(mes, -1))} aria-label="Mês anterior">‹</button>
          <strong style={{ fontSize: 16, minWidth: 150, textAlign: "center" }}>{nomeMes(mes)}</strong>
          <button style={{ ...s.btnSecondary, padding: "10px 14px" }} onClick={() => setMes(somarMes(mes, 1))} aria-label="Próximo mês">›</button>
        </div>
        {mes !== hoje.slice(0, 7) && <button style={s.btnSecondary} onClick={() => setMes(hoje.slice(0, 7))}>Mês atual</button>}
      </div>

      {!dados ? (
        <p style={{ color: "#6E7482" }}>Carregando...</p>
      ) : (
        <>
          {celular ? (
            <div style={{ ...s.card, marginBottom: 16, display: "flex", flexDirection: "column", gap: 10 }}>
              {[
                ["Recebido no mês", t.recebido, `${t.pagas} pagamento(s)`, "#6FD69A"],
                ["A receber", t.aReceber, `${t.pendentes} em aberto`, "#7CC4F0"],
                ["Em atraso", t.atrasado, `${t.atrasadas} vencida(s)`, t.atrasado > 0 ? "#F28B8B" : "#6E7482"],
              ].map(([rot, v, det, cor]) => (
                <div key={rot} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, borderLeft: `3px solid ${cor}`, paddingLeft: 10 }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700 }}>{rot}</div>
                    <div style={{ fontSize: 12, color: "#9AA0AA" }}>{det}</div>
                  </div>
                  <strong style={{ fontSize: 18, whiteSpace: "nowrap" }}>{dinheiro(v)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12, marginBottom: 16 }}>
              <Resumo titulo="Recebido no mês" valor={t.recebido} detalhe={`${t.pagas} pagamento(s), pela data em que entrou`} cor="#6FD69A" />
              <Resumo titulo="A receber" valor={t.aReceber} detalhe={`${t.pendentes} mensalidade(s) em aberto`} cor="#7CC4F0" />
              <Resumo titulo="Em atraso" valor={t.atrasado} detalhe={`${t.atrasadas} vencida(s) sem baixa`} cor={t.atrasado > 0 ? "#F28B8B" : "#6E7482"} />
            </div>
          )}

          <div style={{ ...s.card, marginBottom: 16 }}>
            <strong style={{ fontSize: 16 }}>Dia a dia</strong>
            <p style={{ fontSize: 12.5, color: "#9AA0AA", margin: "4px 0 12px" }}>O que entrou aparece no dia do pagamento; o que falta, no dia do vencimento.</p>
            {dados.porDia.length === 0 && <span style={{ fontSize: 13, color: "#6E7482" }}>Nada neste mês.</span>}
            <div style={{ display: "flex", flexDirection: "column" }}>
              {dados.porDia.map((d) => {
                const pend = pendentesDoDia(d.data);
                return (
                  <div key={d.data} style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "10px 0", borderTop: "1px solid #1C2027", background: d.data === hoje ? "rgba(73,194,160,0.05)" : undefined }}>
                    <div style={{ minWidth: 86 }}>
                      <strong style={{ fontFamily: s.FONTE_DADO }}>{dataBR(d.data).slice(0, 5)}</strong>{" "}
                      <span style={{ fontSize: 12, color: "#6E7482" }}>{DIAS_CURTOS[diaSemana(d.data)]}{d.data === hoje ? " · hoje" : ""}</span>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", flex: 1 }}>
                      {d.recebido > 0 && <span style={s.chip("#0F2A1A", "#6FD69A")}>Entrou {dinheiro(d.recebido)} ({d.pagas})</span>}
                      {d.aReceber > 0 && (
                        <span style={d.atrasado > 0 ? s.chip("#2E1212", "#F28B8B") : s.chip("#132A3A", "#7CC4F0")}>
                          {d.atrasado > 0 ? "Atrasado" : "A receber"} {dinheiro(d.aReceber)} ({d.pendentes})
                        </span>
                      )}
                    </div>
                    {pend.length > 1 && (
                      <button style={{ ...s.linkBtn, color: "#6FD69A" }} onClick={() => setBaixa({ ids: pend.map((m) => m.id), valor: pend.reduce((x, m) => x + Number(m.valor), 0), nome: `${pend.length} assinantes do dia ${dataBR(d.data).slice(0, 5)}` })}>
                        Dar baixa em todos
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
            {[["aberto", "Em aberto"], ["pagas", "Pagas"], ["todas", "Todas"]].map(([v, r]) => (
              <button key={v} type="button" onClick={() => setFiltro(v)} style={{ ...s.chip(filtro === v ? s.OURO_CLARO : "#13171D", filtro === v ? s.OURO_ESCURO : "#9AA0AA"), border: "1px solid #262B33", cursor: "pointer", padding: "6px 12px" }}>
                {r}
              </button>
            ))}
          </div>

          {lista.length === 0 && <div style={{ ...s.card, color: "#6E7482" }}>{filtro === "aberto" ? "Nenhuma mensalidade em aberto neste mês." : "Nada para mostrar."}</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {lista.map((m) => {
              const sit = situacaoMensalidade(m);
              return (
                <div key={m.id} style={{ ...s.card, padding: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ flex: "1 1 180px", minWidth: 0 }}>
                    <strong style={{ fontSize: 15 }}>{m.Assinatura?.Cliente?.nome}</strong>
                    <div style={{ fontSize: 12.5, color: "#9AA0AA" }}>
                      {m.Assinatura?.Plano?.nome || "Plano"} · vence {dataBR(m.vencimento).slice(0, 5)}
                      {m.pagoEm && m.formaPagamento ? ` · ${m.formaPagamento}` : ""}
                    </div>
                  </div>
                  <strong style={{ whiteSpace: "nowrap" }}>{dinheiro(m.pagoEm ? m.valorPago ?? m.valor : m.valor)}</strong>
                  <span style={sit.chip}>{sit.texto}</span>
                  <div className="acoes-agendamento" style={{ display: "flex", gap: 14 }}>
                    {m.pagoEm ? (
                      <button style={{ ...s.linkBtn, color: "#9AA0AA" }} onClick={() => desfazer(m)}>Desfazer baixa</button>
                    ) : (
                      <button style={{ ...s.linkBtn, color: "#6FD69A" }} onClick={() => setBaixa({ ids: [m.id], valor: m.valor, nome: m.Assinatura?.Cliente?.nome })}>Dar baixa</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {baixa && <BaixaModal {...baixa} onClose={() => setBaixa(null)} onFeito={(msg) => { setBaixa(null); onSalvo(msg); }} />}
    </>
  );
}

function Resumo({ titulo, valor, detalhe, cor }) {
  return (
    <div style={{ ...s.card, borderTop: `3px solid ${cor}` }}>
      <div style={{ fontSize: 11.5, fontWeight: 700, color: "#6E7482", textTransform: "uppercase", letterSpacing: "0.06em" }}>{titulo}</div>
      <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4, color: "#E7E9EC" }}>{dinheiro(valor)}</div>
      <div style={{ fontSize: 12.5, color: "#9AA0AA", marginTop: 2 }}>{detalhe}</div>
    </div>
  );
}

// Registrar pagamento (uma ou várias mensalidades)
function BaixaModal({ ids, valor, nome, onClose, onFeito }) {
  const varias = ids.length > 1;
  const [pagoEm, setPagoEm] = useState(hojeISO());
  const [forma, setForma] = useState("Pix");
  const [valorPago, setValorPago] = useState(String(Number(valor)).replace(".", ","));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const confirmar = async () => {
    setErro("");
    setSalvando(true);
    try {
      if (varias) await api.post("/mensalidades/baixa-lote", { ids, pagoEm, formaPagamento: forma });
      else await api.post(`/mensalidades/${ids[0]}/baixa`, { pagoEm, formaPagamento: forma, valorPago: valorPago.replace(",", ".") });
      onFeito(varias ? `Baixa feita em ${ids.length} mensalidades.` : "Pagamento registrado.");
    } catch (e) {
      setErro(erroApi(e, "Não foi possível dar baixa."));
    } finally {
      setSalvando(false);
    }
  };
  return (
    <div style={s.overlay} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div style={{ ...s.modal, maxWidth: 440 }} role="dialog" aria-modal="true">
        <h2 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 800 }}>Dar baixa</h2>
        <p style={{ margin: "0 0 14px", fontSize: 13.5, color: "#9AA0AA" }}>
          {nome} · {dinheiro(valor)}
        </p>
        {erro && <div style={s.errorBox}>{erro}</div>}
        <div className="grade-responsiva" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div>
            <label style={s.label}>Pago em</label>
            <input type="date" style={s.input} value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} />
          </div>
          <div>
            <label style={s.label}>Forma</label>
            <select style={s.input} value={forma} onChange={(e) => setForma(e.target.value)}>
              {FORMAS.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </div>
        </div>
        {!varias && (
          <>
            <label style={{ ...s.label, marginTop: 12 }}>Valor pago (R$)</label>
            <input style={s.input} value={valorPago} onChange={(e) => setValorPago(e.target.value)} inputMode="decimal" />
          </>
        )}
        <p style={{ fontSize: 12, color: "#6E7482", margin: "10px 0 0" }}>O valor entra no caixa na data do pagamento.</p>
        <div className="acoes-modal" style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
          <button type="button" style={s.btnSecondary} onClick={onClose}>Cancelar</button>
          <button type="button" style={{ ...s.btnPrimary, opacity: salvando ? 0.7 : 1 }} onClick={confirmar} disabled={salvando}>
            {salvando ? "Salvando..." : varias ? `Dar baixa em ${ids.length}` : "Confirmar pagamento"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------- Formulários -------------------------------
function FormPlano({ form, setForm, servicos, erro, setErro, onSalvo }) {
  const [salvando, setSalvando] = useState(false);
  const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const porCategoria = useMemo(() => {
    const mapa = {};
    const usados = new Set(form.itens.map((i) => i.servicoId));
    servicos.filter((x) => x.ativo || usados.has(x.id)).forEach((x) => (mapa[x.categoria || "Outros"] = mapa[x.categoria || "Outros"] || []).push(x));
    return Object.entries(mapa);
  }, [servicos, form.itens]);
  const item = (id) => form.itens.find((i) => i.servicoId === id);
  const alternar = (id) => set("itens", item(id) ? form.itens.filter((i) => i.servicoId !== id) : [...form.itens, { servicoId: id, ilimitado: false, quantidade: 4 }]);
  const mudarItem = (id, d) => set("itens", form.itens.map((i) => (i.servicoId === id ? { ...i, ...d } : i)));

  const salvar = async () => {
    setErro("");
    if (!form.nome.trim()) return setErro("Informe o nome do plano.");
    if (String(form.valor).trim() === "") return setErro("Informe o valor da mensalidade.");
    if (!form.itens.length) return setErro("Escolha pelo menos um serviço do plano.");
    setSalvando(true);
    const corpo = {
      nome: form.nome.trim(),
      descricao: form.descricao,
      valor: String(form.valor).replace(",", "."),
      diaVencimento: Number(form.diaVencimento),
      ativo: form.ativo,
      itens: form.itens.map((i) => (i.ilimitado ? { servicoId: i.servicoId, ilimitado: true } : { servicoId: i.servicoId, quantidade: Number(i.quantidade) })),
    };
    try {
      if (form.id) await api.put(`/planos/${form.id}`, corpo);
      else await api.post("/planos", corpo);
      onSalvo(form.id ? "Plano atualizado. As mensalidades em aberto passam a usar o novo valor." : "Plano cadastrado.");
    } catch (e) {
      setErro(erroApi(e, "Não foi possível salvar o plano."));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div style={s.overlay} onMouseDown={(e) => e.target === e.currentTarget && setForm(null)}>
      <div style={{ ...s.modal, maxWidth: 640 }} role="dialog" aria-modal="true">
        <Cabecalho titulo={form.id ? "Editar plano" : "Novo plano"} onClose={() => setForm(null)} />
        {erro && <div style={s.errorBox}>{erro}</div>}
        <label style={s.label}>Nome do plano</label>
        <input style={s.input} value={form.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Clube da barba" />
        <div className="grade-responsiva" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
          <div>
            <label style={s.label}>Mensalidade (R$)</label>
            <input style={s.input} value={form.valor} onChange={(e) => set("valor", e.target.value)} inputMode="decimal" placeholder="50,00" />
          </div>
          <div>
            <label style={s.label}>Vence todo dia</label>
            <select style={s.input} value={form.diaVencimento} onChange={(e) => set("diaVencimento", e.target.value)}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>{d}{d > 28 ? " (ou o último dia do mês)" : ""}</option>
              ))}
            </select>
          </div>
        </div>
        <label style={{ ...s.label, marginTop: 12 }}>Descrição (opcional)</label>
        <input style={s.input} value={form.descricao || ""} onChange={(e) => set("descricao", e.target.value)} placeholder="Ex.: barba toda semana + 2 cortes" />

        <label style={{ ...s.label, marginTop: 16 }}>O que o plano inclui</label>
        <p style={{ fontSize: 12, color: "#6E7482", margin: "0 0 8px" }}>Marque os serviços e diga se são ilimitados ou quantas vezes por mês. A contagem recomeça todo dia 1º.</p>
        <EscolhaServicos porCategoria={porCategoria} item={item} alternar={alternar} mudarItem={mudarItem} />

        {form.id && (
          <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 14, cursor: "pointer" }}>
            <input type="checkbox" checked={form.ativo} onChange={(e) => set("ativo", e.target.checked)} style={{ accentColor: s.OURO }} />
            Plano ativo (aceita novos assinantes)
          </label>
        )}
        <div className="acoes-modal" style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
          <button type="button" style={s.btnSecondary} onClick={() => setForm(null)}>Cancelar</button>
          <button type="button" style={{ ...s.btnPrimary, opacity: salvando ? 0.7 : 1 }} onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar plano"}</button>
        </div>
      </div>
    </div>
  );
}

function EscolhaServicos({ porCategoria, item, alternar, mudarItem }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 300, overflowY: "auto", paddingRight: 4 }}>
      {porCategoria.map(([cat, lista]) => (
        <div key={cat}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#6E7482", marginBottom: 6 }}>{cat}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {lista.map((x) => {
              const it = item(x.id);
              return (
                <div key={x.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, padding: "8px 10px", borderRadius: 10, border: `1.5px solid ${it ? "#49C2A0" : "#262B33"}`, background: it ? "#0F2B24" : "#13171D" }}>
                  <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", flex: "1 1 160px", minWidth: 0, minHeight: 32 }}>
                    <input type="checkbox" checked={!!it} onChange={() => alternar(x.id)} style={{ accentColor: s.OURO, width: 18, height: 18 }} />
                    <span style={{ fontSize: 14 }}>
                      <strong>{x.nome}</strong> <span style={{ color: "#6E7482", fontSize: 12.5 }}>{dinheiro(x.preco)}</span>
                    </span>
                  </label>
                  {it && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, cursor: "pointer" }}>
                        <input type="checkbox" checked={it.ilimitado} onChange={(e) => mudarItem(x.id, { ilimitado: e.target.checked })} style={{ accentColor: s.OURO }} />
                        Ilimitado
                      </label>
                      {!it.ilimitado && (
                        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5 }}>
                          <input type="number" min="1" style={{ ...s.input, width: 72, padding: "6px 8px" }} value={it.quantidade} onChange={(e) => mudarItem(x.id, { quantidade: e.target.value })} />
                          por mês
                        </label>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function FormAssinante({ form, setForm, planos, nomesServicos, erro, setErro, onSalvo }) {
  const [sugestoes, setSugestoes] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const plano = planos.find((p) => String(p.id) === form.planoId);
  const opcoes = planos.filter((p) => p.ativo || String(p.id) === form.planoId);

  // Sugere clientes já cadastrados enquanto digita o nome
  useEffect(() => {
    if (form.id || form.nome.trim().length < 2) return setSugestoes([]);
    const t = setTimeout(() => {
      api.get("/clientes", { params: { q: form.nome.trim() } }).then((r) => setSugestoes((r.data || []).slice(0, 5))).catch(() => setSugestoes([]));
    }, 250);
    return () => clearTimeout(t);
  }, [form.nome, form.id]);

  const salvar = async () => {
    setErro("");
    if (!form.nome.trim()) return setErro("Informe o nome do cliente.");
    if (form.telefone.replace(/\D/g, "").length < 10) return setErro("Informe o telefone com DDD (é por ele que o WhatsApp reconhece o assinante).");
    if (!form.planoId) return setErro("Escolha o plano.");
    setSalvando(true);
    const corpo = {
      nome: form.nome.trim(),
      telefone: form.telefone,
      planoId: Number(form.planoId),
      inicio: form.inicio || null,
      fim: form.fim || null,
      valor: String(form.valor).trim() === "" ? null : String(form.valor).replace(",", "."),
      diaVencimento: form.diaVencimento === "" ? null : Number(form.diaVencimento),
      ativa: form.ativa,
      observacoes: form.observacoes,
    };
    try {
      if (form.id) await api.put(`/assinaturas/${form.id}`, corpo);
      else await api.post("/assinaturas", corpo);
      onSalvo(form.id ? "Assinatura atualizada." : "Assinante cadastrado.");
    } catch (e) {
      setErro(erroApi(e, "Não foi possível salvar a assinatura."));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div style={s.overlay} onMouseDown={(e) => e.target === e.currentTarget && setForm(null)}>
      <div style={{ ...s.modal, maxWidth: 560 }} role="dialog" aria-modal="true">
        <Cabecalho titulo={form.id ? "Editar assinatura" : "Novo assinante"} onClose={() => setForm(null)} />
        {erro && <div style={s.errorBox}>{erro}</div>}

        <div className="grade-responsiva" style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 12 }}>
          <div style={{ position: "relative" }}>
            <label style={s.label}>Cliente</label>
            <input style={s.input} value={form.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Nome do cliente" autoComplete="off" />
            {sugestoes.length > 0 && (
              <div style={{ position: "absolute", left: 0, right: 0, top: "100%", marginTop: 4, background: "#13171D", border: "1px solid #262B33", borderRadius: 10, zIndex: 5, overflow: "hidden", boxShadow: "0 12px 32px rgba(0,0,0,0.55)" }}>
                {sugestoes.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setForm((f) => ({ ...f, nome: c.nome, telefone: c.telefone }));
                      setSugestoes([]);
                    }}
                    style={{ display: "block", width: "100%", textAlign: "left", padding: "10px 12px", border: "none", borderBottom: "1px solid #1C2027", background: "#13171D", color: "#E7E9EC", cursor: "pointer", fontSize: 14 }}
                  >
                    {c.nome} <span style={{ color: "#9AA0AA", fontSize: 12.5 }}>· {telefoneTexto(c.telefone)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <label style={s.label}>Telefone / WhatsApp</label>
            <input style={s.input} value={form.telefone} onChange={(e) => set("telefone", e.target.value)} placeholder="(81) 99999-9999" inputMode="tel" />
          </div>
        </div>

        <label style={{ ...s.label, marginTop: 12 }}>Plano</label>
        <select style={s.input} value={form.planoId} onChange={(e) => set("planoId", e.target.value)}>
          <option value="">Escolha o plano</option>
          {opcoes.map((p) => (
            <option key={p.id} value={p.id}>{p.nome} · {dinheiro(p.valor)} · dia {p.diaVencimento}</option>
          ))}
        </select>
        {plano && <p style={{ fontSize: 12.5, color: "#7CE0C4", margin: "6px 0 0" }}>Inclui: {(plano.itens || []).map((it) => textoItem(it, nomesServicos)).join(" · ")}</p>}

        <div className="grade-responsiva" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
          <div>
            <label style={s.label}>Início</label>
            <input type="date" style={s.input} value={form.inicio} onChange={(e) => set("inicio", e.target.value)} />
          </div>
          <div>
            <label style={s.label}>Fim (opcional)</label>
            <input type="date" style={s.input} value={form.fim} onChange={(e) => set("fim", e.target.value)} />
          </div>
        </div>

        <details style={{ marginTop: 14 }} open={!!(form.valor || form.diaVencimento)}>
          <summary style={{ cursor: "pointer", fontSize: 13.5, color: "#9AA0AA" }}>Valor ou vencimento diferente do plano</summary>
          <div className="grade-responsiva" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>
            <div>
              <label style={s.label}>Mensalidade (R$)</label>
              <input style={s.input} value={form.valor} onChange={(e) => set("valor", e.target.value)} inputMode="decimal" placeholder={plano ? `do plano: ${dinheiro(plano.valor)}` : "do plano"} />
            </div>
            <div>
              <label style={s.label}>Vence todo dia</label>
              <select style={s.input} value={form.diaVencimento} onChange={(e) => set("diaVencimento", e.target.value)}>
                <option value="">{plano ? `do plano: dia ${plano.diaVencimento}` : "do plano"}</option>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>
        </details>

        <label style={{ ...s.label, marginTop: 14 }}>Observações</label>
        <textarea style={{ ...s.input, minHeight: 52, resize: "vertical" }} value={form.observacoes} onChange={(e) => set("observacoes", e.target.value)} placeholder="Ex.: paga no cartão" />

        <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 14, cursor: "pointer" }}>
          <input type="checkbox" checked={form.ativa} onChange={(e) => set("ativa", e.target.checked)} style={{ accentColor: s.OURO }} />
          Assinatura ativa
        </label>

        <div className="acoes-modal" style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
          <button type="button" style={s.btnSecondary} onClick={() => setForm(null)}>Cancelar</button>
          <button type="button" style={{ ...s.btnPrimary, opacity: salvando ? 0.7 : 1 }} onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </div>
      </div>
    </div>
  );
}

function Cabecalho({ titulo, onClose }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{titulo}</h2>
      <button type="button" onClick={onClose} aria-label="Fechar" style={{ border: "none", background: "none", fontSize: 26, lineHeight: 1, color: "#6E7482", cursor: "pointer", padding: 4 }}>×</button>
    </div>
  );
}
