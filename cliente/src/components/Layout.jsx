import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api } from "../services/api";
import { PAPEIS, useAuth } from "../auth";
import * as s from "../styles";
import { erroApi } from "../utils";
import { Icone, LogoIcone, Logotipo } from "./Marca";
import useCelular from "../useCelular";

// Cabeçalho com a marca Amora Flow e menu lateral recolhível.
// O admin escolhe o negócio no cabeçalho; os demais veem só o próprio.
export default function Layout() {
  const { usuario, sair, ehAdmin, podeGerir, podeAgendar, negocioId, setNegocioId } = useAuth();
  const navegar = useNavigate();
  const local = useLocation();
  const celular = useCelular();
  const [gavetaAberta, setGavetaAberta] = useState(false); // menu no celular
  const [usaAssinaturas, setUsaAssinaturas] = useState(false);
  const [recolhido, setRecolhido] = useState(() => {
    try {
      return localStorage.getItem("agenda.menuRecolhido") === "1";
    } catch {
      return false;
    }
  });
  const [negocios, setNegocios] = useState([]);
  const [nomeNegocio, setNomeNegocio] = useState("");
  const [menuUsuario, setMenuUsuario] = useState(false);
  const [trocarSenha, setTrocarSenha] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem("agenda.menuRecolhido", recolhido ? "1" : "0");
    } catch {
      /* sem localStorage */
    }
  }, [recolhido]);

  useEffect(() => {
    if (ehAdmin) api.get("/admin/negocios").then((r) => setNegocios(r.data || [])).catch(() => {});
  }, [ehAdmin, negocioId]);

  useEffect(() => {
    if (!negocioId) {
      setNomeNegocio("");
      setUsaAssinaturas(false);
      return undefined;
    }
    const ler = () =>
      api
        .get("/negocio")
        .then((r) => {
          setNomeNegocio(r.data?.nome || "");
          setUsaAssinaturas(!!r.data?.usaAssinaturas);
        })
        .catch(() => setNomeNegocio(""));
    ler();
    // Configurações avisam quando o negócio muda (ex.: ligou as assinaturas)
    window.addEventListener("negocio-atualizado", ler);
    return () => window.removeEventListener("negocio-atualizado", ler);
  }, [negocioId]);

  // No celular, o menu fecha ao trocar de página e trava a rolagem enquanto aberto
  useEffect(() => setGavetaAberta(false), [local.pathname]);
  useEffect(() => {
    if (!celular) setGavetaAberta(false);
  }, [celular]);
  useEffect(() => {
    document.body.style.overflow = gavetaAberta ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [gavetaAberta]);

  const MENU = [
    { to: "/", label: "Agenda", icone: "agenda", end: true, ver: !!negocioId },
    { to: "/agendamentos", label: "Agendamentos", icone: "lista", ver: !!negocioId },
    { to: "/financeiro", label: "Financeiro", icone: "dinheiro", ver: !!negocioId && podeAgendar },
    { to: "/assinantes", label: "Assinaturas", icone: "assinatura", ver: !!negocioId && podeAgendar && usaAssinaturas },
    { to: "/profissionais", label: "Profissionais", icone: "pessoas", ver: !!negocioId && podeGerir },
    { to: "/servicos", label: "Serviços", icone: "tesoura", ver: !!negocioId && podeGerir },
    { to: "/configuracoes", label: "Configurações", icone: "ajustes", ver: !!negocioId && podeGerir },
    { secao: "Administração", ver: ehAdmin },
    { to: "/admin/negocios", label: "Negócios", icone: "predio", ver: ehAdmin },
    { to: "/admin/usuarios", label: "Acessos", icone: "chave", ver: ehAdmin },
  ].filter((m) => m.ver);

  const escolherNegocio = (id) => {
    setNegocioId(id || null);
    navegar(id ? "/" : "/admin/negocios");
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <header style={S.header}>
        <button type="button" onClick={() => (celular ? setGavetaAberta(true) : setRecolhido((v) => !v))} style={S.hamburguer} aria-label="Abrir menu"><Icone nome="menu" tamanho={20} /></button>
        <LogoIcone tamanho={celular ? 34 : 40} />
        <div className="esconde-celular" style={{ paddingRight: 14, marginRight: 2, borderRight: "1px solid #262B33" }}><Logotipo tamanho={15} /></div>
        <div style={{ minWidth: 0 }} className={ehAdmin ? "esconde-celular" : ""}>
          <div style={{ fontWeight: 700, fontSize: 16, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {nomeNegocio || (ehAdmin ? "Painel do administrador" : "Agenda")}
          </div>
          {!celular && <div style={{ fontSize: 12, color: "#9AA0AA" }}>Agenda, profissionais e financeiro</div>}
        </div>

        {ehAdmin && (
          <select
            value={negocioId || ""}
            onChange={(e) => escolherNegocio(e.target.value)}
            style={{ ...s.input, width: celular ? "auto" : "min(260px, 48vw)", flex: celular ? "1 1 0" : undefined, minWidth: 0, marginLeft: celular ? 0 : 4, height: 38, padding: "6px 12px", background: "#0D1014", border: "1.5px solid #262B33" }}
            title="Negócio em que você está trabalhando"
          >
            <option value="">— Escolha um negócio —</option>
            {negocios.map((n) => (
              <option key={n.id} value={n.id}>{n.nome}{n.ativo ? "" : " (inativo)"}</option>
            ))}
          </select>
        )}

        <div style={{ marginLeft: "auto", position: "relative", flexShrink: 0 }}>
          <button type="button" onClick={() => setMenuUsuario((v) => !v)} style={S.usuario}>
            <span style={S.avatar}>{(usuario?.nome || "?").slice(0, 1).toUpperCase()}</span>
            <span className="esconde-celular" style={{ textAlign: "left", lineHeight: 1.15 }}>
              <span style={{ display: "block", fontWeight: 700, fontSize: 13.5 }}>{usuario?.nome}</span>
              <span style={{ display: "block", fontSize: 11.5, color: "#9AA0AA" }}>{PAPEIS[usuario?.papel]}</span>
            </span>
          </button>
          {menuUsuario && <div style={{ position: "fixed", inset: 0, zIndex: 55 }} onClick={() => setMenuUsuario(false)} />}
          {menuUsuario && (
            <div style={S.menuUsuario} onMouseLeave={() => !celular && setMenuUsuario(false)}>
              <div style={{ padding: "8px 12px", fontSize: 12.5, color: "#9AA0AA", borderBottom: "1px solid #1C2027" }}>{usuario?.email}</div>
              <button type="button" style={S.itemMenu} onClick={() => { setMenuUsuario(false); setTrocarSenha(true); }}>Trocar senha</button>
              <button type="button" style={{ ...S.itemMenu, color: "#F28B8B" }} onClick={sair}>Sair</button>
            </div>
          )}
        </div>
      </header>

      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        {celular && gavetaAberta && <div style={S.fundoGaveta} onClick={() => setGavetaAberta(false)} />}
        <nav
          style={celular ? { ...S.sidebar, ...S.gaveta, transform: gavetaAberta ? "translateX(0)" : "translateX(-105%)" } : { ...S.sidebar, width: recolhido ? 64 : 220 }}
          aria-hidden={celular && !gavetaAberta ? true : undefined}
        >
          {celular && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "2px 4px 14px", marginBottom: 6, borderBottom: "1px solid #1C2027" }}>
              <Logotipo tamanho={14} />
              <button type="button" onClick={() => setGavetaAberta(false)} style={{ ...S.hamburguer, width: 36, height: 36 }} aria-label="Fechar menu"><Icone nome="fechar" tamanho={18} /></button>
            </div>
          )}
          {MENU.map((m, i) => {
            const compacto = recolhido && !celular;
            return m.secao ? (
              !compacto && <div key={`s${i}`} style={S.secao}>{m.secao}</div>
            ) : (
              <NavLink
                key={m.to}
                to={m.to}
                end={m.end}
                title={m.label}
                style={({ isActive }) => ({ ...S.item, ...(celular ? { padding: "13px 12px", fontSize: 15 } : {}), ...(isActive ? S.itemAtivo : {}), justifyContent: compacto ? "center" : "flex-start" })}
              >
                <Icone nome={m.icone} tamanho={19} />
                {!compacto && <span>{m.label}</span>}
              </NavLink>
            );
          })}
        </nav>
        <main style={{ flex: 1, minWidth: 0 }}>
          <Outlet key={negocioId || "sem-negocio"} />
        </main>
      </div>

      {trocarSenha && <TrocarSenha onClose={() => setTrocarSenha(false)} />}
    </div>
  );
}

function TrocarSenha({ onClose }) {
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState(false);
  const salvar = async () => {
    setErro("");
    try {
      await api.put("/auth/senha", { atual, nova });
      setOk(true);
      setTimeout(onClose, 1200);
    } catch (e) {
      setErro(erroApi(e, "Não foi possível trocar a senha."));
    }
  };
  return (
    <div style={s.overlay} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div style={{ ...s.modal, maxWidth: 400 }}>
        <h2 style={{ margin: "0 0 14px", fontSize: 20, fontWeight: 800 }}>Trocar senha</h2>
        {erro && <div style={s.errorBox}>{erro}</div>}
        {ok && <div style={s.successBox}>Senha alterada.</div>}
        <label style={s.label}>Senha atual</label>
        <input type="password" style={s.input} value={atual} onChange={(e) => setAtual(e.target.value)} />
        <label style={{ ...s.label, marginTop: 12 }}>Nova senha (mínimo 6 caracteres)</label>
        <input type="password" style={s.input} value={nova} onChange={(e) => setNova(e.target.value)} />
        <div className="acoes-modal" style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
          <button style={s.btnSecondary} onClick={onClose}>Cancelar</button>
          <button style={s.btnPrimary} onClick={salvar}>Salvar</button>
        </div>
      </div>
    </div>
  );
}

const S = {
  header: {
    display: "flex",
    alignItems: "center",
    gap: "var(--header-gap, 12px)",
    padding: "var(--header-pad, 12px 24px)",
    color: "#E7E9EC",
    background: "rgba(13,16,20,0.92)",
    backdropFilter: "blur(10px)",
    borderBottom: "1px solid #1C2027",
    boxShadow: "inset 0 -1px 0 rgba(73,194,160,0.22)",
    position: "sticky",
    top: 0,
    zIndex: 50,
  },
  hamburguer: { border: "1px solid #262B33", background: "#13171D", color: "#D4D8DD", width: 40, height: 40, borderRadius: 10, cursor: "pointer", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" },
  logo: { width: 38, height: 38, borderRadius: 12, background: "rgba(255,255,255,0.08)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 19, flexShrink: 0 },
  usuario: { display: "flex", alignItems: "center", gap: 10, border: "1px solid #262B33", background: "#13171D", color: "#E7E9EC", padding: "5px 12px 5px 5px", borderRadius: 999, cursor: "pointer" },
  avatar: { width: 30, height: 30, borderRadius: "50%", background: "linear-gradient(135deg, #7CE0C4, #49C2A0 55%, #2F8F76)", color: "#07110E", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800 },
  menuUsuario: { position: "absolute", right: 0, top: 46, background: "#13171D", border: "1px solid #262B33", borderRadius: 12, boxShadow: "0 12px 32px rgba(0,0,0,0.55)", minWidth: 220, overflow: "hidden", zIndex: 60 },
  itemMenu: { display: "block", width: "100%", textAlign: "left", border: "none", background: "#13171D", padding: "10px 12px", fontSize: 14, color: "#D4D8DD", cursor: "pointer" },
  sidebar: {
    flexShrink: 0,
    background: "#0A0D11",
    borderRight: "1px solid #1C2027",
    padding: "18px 10px",
    display: "flex",
    flexDirection: "column",
    gap: 3,
    transition: "width 0.2s ease",
    position: "sticky",
    top: 65,
    height: "calc(100vh - 65px)",
  },
  // Gaveta do celular: fica por cima do conteúdo e entra pela esquerda
  gaveta: { position: "fixed", top: 0, left: 0, bottom: 0, height: "100dvh", width: "min(280px, 82vw)", zIndex: 90, transition: "transform 0.22s ease", boxShadow: "12px 0 40px rgba(0,0,0,0.6)", overflowY: "auto", paddingTop: "max(14px, env(safe-area-inset-top))" },
  fundoGaveta: { position: "fixed", inset: 0, background: "rgba(5,7,9,0.6)", zIndex: 85 },
  secao: { fontSize: 11, fontWeight: 700, color: "#6E7482", textTransform: "uppercase", letterSpacing: "0.08em", padding: "16px 12px 6px" },
  item: { display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, fontSize: 14, fontWeight: 600, color: "#9AA0AA", textDecoration: "none", transition: "background 0.15s ease, color 0.15s ease" },
  itemAtivo: { background: "#0F2B24", color: "#7CE0C4", boxShadow: "inset 2px 0 0 #49C2A0" },
};
