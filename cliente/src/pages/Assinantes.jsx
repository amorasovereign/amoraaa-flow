import { useEffect, useMemo, useState } from "react";
import { api } from "../services/api";
import * as s from "../styles";
import { dataBR, erroApi, hojeISO, telefoneTexto } from "../utils";

const VAZIO = { nome: "", telefone: "", plano: "", inicio: "", fim: "", ativa: true, observacoes: "", itens: [] };

// Situação da assinatura hoje
function situacao(a) {
  const hoje = hojeISO();
  if (!a.ativa) return { texto: "Inativa", chip: s.chip("#1F2127", "#9AA0AA") };
  if (a.fim && a.fim < hoje) return { texto: "Vencida", chip: s.chip("#2E1212", "#F28B8B") };
  if (a.inicio && a.inicio > hoje) return { texto: `Começa ${dataBR(a.inicio)}`, chip: s.chip("#132A3A", "#7CC4F0") };
  return { texto: "Ativa", chip: s.chip("#0F2A1A", "#6FD69A") };
}

// Clientes que já pagam um plano: quais serviços têm (ilimitados ou por mês)
// e quanto já usaram no mês atual.
export default function Assinantes() {
  const [lista, setLista] = useState([]);
  const [servicos, setServicos] = useState([]);
  const [form, setForm] = useState(null); // null = fechado
  const [busca, setBusca] = useState("");
  const [soAtivas, setSoAtivas] = useState(true);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");
  const [carregando, setCarregando] = useState(true);

  const carregar = () => {
    api
      .get("/assinaturas")
      .then((r) => setLista(r.data || []))
      .catch((e) => setErro(erroApi(e, "Não foi possível carregar as assinaturas.")))
      .finally(() => setCarregando(false));
  };
  useEffect(() => {
    carregar();
    api.get("/servicos").then((r) => setServicos(r.data || [])).catch(() => {});
  }, []);
  useEffect(() => {
    if (!sucesso) return;
    const t = setTimeout(() => setSucesso(""), 4000);
    return () => clearTimeout(t);
  }, [sucesso]);

  const termo = busca.trim().toLowerCase();
  const digitos = busca.replace(/\D/g, "");
  const filtradas = lista.filter((a) => {
    if (soAtivas && !a.ativa) return false;
    if (!termo) return true;
    return `${a.Cliente?.nome || ""} ${a.plano || ""}`.toLowerCase().includes(termo) || (digitos && String(a.Cliente?.telefone || "").includes(digitos));
  });

  const abrirNovo = () => {
    setErro("");
    setForm({ ...VAZIO, inicio: hojeISO() });
  };
  const abrirEdicao = (a) => {
    setErro("");
    setForm({
      id: a.id,
      nome: a.Cliente?.nome || "",
      telefone: a.Cliente?.telefone || "",
      plano: a.plano || "",
      inicio: a.inicio || "",
      fim: a.fim || "",
      ativa: a.ativa,
      observacoes: a.observacoes || "",
      itens: (a.itens || []).map((i) => ({ servicoId: i.servicoId, ilimitado: !!i.ilimitado, quantidade: i.quantidade || "" })),
    });
  };

  const alternarAtiva = async (a) => {
    try {
      await api.put(`/assinaturas/${a.id}`, { ativa: !a.ativa });
      setSucesso(a.ativa ? "Assinatura desativada." : "Assinatura reativada.");
      carregar();
    } catch (e) {
      setErro(erroApi(e, "Não foi possível alterar a assinatura."));
    }
  };
  const excluir = async (a) => {
    if (!window.confirm(`Excluir a assinatura de ${a.Cliente?.nome}? Os agendamentos já feitos não mudam.`)) return;
    try {
      await api.delete(`/assinaturas/${a.id}`);
      setSucesso("Assinatura excluída.");
      carregar();
    } catch (e) {
      setErro(erroApi(e, "Não foi possível excluir."));
    }
  };

  const ativas = lista.filter((a) => a.ativa).length;

  return (
    <div className="pagina" style={s.page}>
      <div style={s.headerRow}>
        <div>
          <h1 style={s.title}>Assinantes</h1>
          <p style={s.subtitle}>{ativas} assinatura(s) ativa(s) · serviços ilimitados ou com quantidade por mês</p>
        </div>
        <button style={s.btnPrimary} onClick={abrirNovo}>+ Novo assinante</button>
      </div>

      {sucesso && <div style={s.successBox}>{sucesso}</div>}
      {erro && !form && <div style={s.errorBox}>{erro}</div>}

      <div style={{ ...s.card, marginBottom: 16, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div style={{ flex: "1 1 240px" }}>
          <label style={s.label}>Buscar</label>
          <input style={s.input} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, telefone ou plano..." />
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, cursor: "pointer", height: 42 }}>
          <input type="checkbox" checked={soAtivas} onChange={(e) => setSoAtivas(e.target.checked)} style={{ accentColor: s.OURO }} />
          Só ativas
        </label>
      </div>

      {!carregando && filtradas.length === 0 && (
        <div style={{ ...s.card, textAlign: "center", color: "#9AA0AA", padding: 32 }}>
          {lista.length ? "Nenhuma assinatura encontrada com esse filtro." : "Nenhum assinante cadastrado ainda. Use “+ Novo assinante” para cadastrar quem já paga um plano."}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 320px), 1fr))", gap: 16 }}>
        {filtradas.map((a) => {
          const sit = situacao(a);
          return (
            <div key={a.id} style={{ ...s.card, display: "flex", flexDirection: "column", gap: 12, opacity: a.ativa ? 1 : 0.7 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 16, overflowWrap: "anywhere" }}>{a.Cliente?.nome}</div>
                  <div style={{ fontSize: 13, color: "#9AA0AA" }}>{telefoneTexto(a.Cliente?.telefone)}</div>
                </div>
                <span style={sit.chip}>{sit.texto}</span>
              </div>
              <div style={{ fontSize: 13, color: "#9AA0AA" }}>
                {a.plano ? <strong style={{ color: "#7CE0C4" }}>{a.plano}</strong> : "Sem nome de plano"}
                {" · "}
                {a.inicio ? `desde ${dataBR(a.inicio)}` : "sem data de início"}
                {a.fim ? ` · até ${dataBR(a.fim)}` : ""}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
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
              <div style={{ display: "flex", gap: 16, marginTop: "auto", paddingTop: 4, flexWrap: "wrap" }}>
                <button style={s.linkBtn} onClick={() => abrirEdicao(a)}>Editar</button>
                <button style={s.linkBtn} onClick={() => alternarAtiva(a)}>{a.ativa ? "Desativar" : "Reativar"}</button>
                <button style={{ ...s.linkBtn, color: "#F28B8B" }} onClick={() => excluir(a)}>Excluir</button>
              </div>
            </div>
          );
        })}
      </div>

      {form && (
        <FormAssinatura
          form={form}
          setForm={setForm}
          servicos={servicos}
          erro={erro}
          setErro={setErro}
          onSalvo={(msg) => {
            setForm(null);
            setSucesso(msg);
            carregar();
          }}
        />
      )}
    </div>
  );
}

function FormAssinatura({ form, setForm, servicos, erro, setErro, onSalvo }) {
  const [sugestoes, setSugestoes] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  // Sugere clientes já cadastrados enquanto digita o nome
  useEffect(() => {
    if (form.id || form.nome.trim().length < 2) return setSugestoes([]);
    const t = setTimeout(() => {
      api.get("/clientes", { params: { q: form.nome.trim() } }).then((r) => setSugestoes((r.data || []).slice(0, 5))).catch(() => setSugestoes([]));
    }, 250);
    return () => clearTimeout(t);
  }, [form.nome, form.id]);

  const porCategoria = useMemo(() => {
    const mapa = {};
    const usados = new Set(form.itens.map((i) => i.servicoId));
    servicos
      .filter((x) => x.ativo || usados.has(x.id))
      .forEach((x) => (mapa[x.categoria || "Outros"] = mapa[x.categoria || "Outros"] || []).push(x));
    return Object.entries(mapa);
  }, [servicos, form.itens]);

  const item = (id) => form.itens.find((i) => i.servicoId === id);
  const alternar = (id) =>
    set("itens", item(id) ? form.itens.filter((i) => i.servicoId !== id) : [...form.itens, { servicoId: id, ilimitado: false, quantidade: 4 }]);
  const mudarItem = (id, d) => set("itens", form.itens.map((i) => (i.servicoId === id ? { ...i, ...d } : i)));

  const salvar = async () => {
    setErro("");
    if (!form.nome.trim()) return setErro("Informe o nome do cliente.");
    if (form.telefone.replace(/\D/g, "").length < 10) return setErro("Informe o telefone com DDD (é por ele que o WhatsApp reconhece o assinante).");
    if (!form.itens.length) return setErro("Escolha pelo menos um serviço da assinatura.");
    setSalvando(true);
    const corpo = {
      nome: form.nome.trim(),
      telefone: form.telefone,
      plano: form.plano,
      inicio: form.inicio || null,
      fim: form.fim || null,
      ativa: form.ativa,
      observacoes: form.observacoes,
      itens: form.itens.map((i) => (i.ilimitado ? { servicoId: i.servicoId, ilimitado: true } : { servicoId: i.servicoId, quantidade: Number(i.quantidade) })),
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
    <div style={s.overlay} className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && setForm(null)}>
      <div style={{ ...s.modal, maxWidth: 640 }} className="caixa-modal" role="dialog" aria-modal="true">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{form.id ? "Editar assinatura" : "Novo assinante"}</h2>
          <button type="button" onClick={() => setForm(null)} aria-label="Fechar" style={{ border: "none", background: "none", fontSize: 26, lineHeight: 1, color: "#6E7482", cursor: "pointer", padding: 4 }}>×</button>
        </div>
        {erro && <div style={s.errorBox}>{erro}</div>}

        <div className="grade-responsiva" style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 12 }}>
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

        <div className="grade-responsiva" style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", gap: 12, marginTop: 12 }}>
          <div>
            <label style={s.label}>Nome do plano (opcional)</label>
            <input style={s.input} value={form.plano} onChange={(e) => set("plano", e.target.value)} placeholder="Ex.: Clube da barba" />
          </div>
          <div>
            <label style={s.label}>Início</label>
            <input type="date" style={s.input} value={form.inicio} onChange={(e) => set("inicio", e.target.value)} />
          </div>
          <div>
            <label style={s.label}>Fim (opcional)</label>
            <input type="date" style={s.input} value={form.fim} onChange={(e) => set("fim", e.target.value)} />
          </div>
        </div>

        <label style={{ ...s.label, marginTop: 16 }}>Serviços da assinatura</label>
        <p style={{ fontSize: 12, color: "#6E7482", margin: "0 0 8px" }}>Marque os serviços e diga se são ilimitados ou quantos por mês. A contagem recomeça todo dia 1º.</p>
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
                        <strong style={{ fontSize: 14 }}>{x.nome}</strong>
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

        <label style={{ ...s.label, marginTop: 16 }}>Observações</label>
        <textarea style={{ ...s.input, minHeight: 56, resize: "vertical" }} value={form.observacoes} onChange={(e) => set("observacoes", e.target.value)} placeholder="Forma de pagamento, dia de vencimento..." />

        <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 14, cursor: "pointer" }}>
          <input type="checkbox" checked={form.ativa} onChange={(e) => set("ativa", e.target.checked)} style={{ accentColor: s.OURO }} />
          Assinatura ativa
        </label>

        <div className="acoes-modal" style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
          <button type="button" style={s.btnSecondary} onClick={() => setForm(null)}>Cancelar</button>
          <button type="button" style={{ ...s.btnPrimary, opacity: salvando ? 0.7 : 1 }} onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
