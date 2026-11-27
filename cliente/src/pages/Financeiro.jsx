import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../services/api";
import * as s from "../styles";
import { DIAS_CURTOS, MESES, dataBR, diaSemana, dinheiro, duracaoTexto, fimDoMes, hojeISO } from "../utils";

// Estimativa de entrada: hoje, semana, mês e período escolhido, dia a dia.
export default function Financeiro() {
  const hoje = hojeISO();
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [assin, setAssin] = useState(null); // mensalidades do mês (null se o negócio não usa)

  useEffect(() => {
    setDados(null);
    api
      .get("/relatorios/resumo", { params: { de: `${mes}-01`, ate: fimDoMes(mes) } })
      .then((r) => {
        setDados(r.data);
        setErro("");
      })
      .catch(() => setErro("Não foi possível carregar o financeiro."));
    api.get("/mensalidades/resumo", { params: { mes } }).then((r) => setAssin(r.data)).catch(() => setAssin(null));
  }, [mes]);

  const [ano, mesNum] = mes.split("-").map(Number);
  const mudarMes = (delta) => {
    const d = new Date(ano, mesNum - 1 + delta, 1);
    setMes(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };
  const maxDia = Math.max(1, ...(dados?.porDia || []).map((d) => d.previsto));

  const CardResumo = ({ titulo, p, destaque }) => (
    <div style={{ ...s.card, borderTop: `4px solid ${destaque || s.OURO}` }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: "#6E7482", textTransform: "uppercase" }}>{titulo}</div>
      <div style={{ fontSize: 26, fontWeight: 800, margin: "6px 0 2px" }}>{dinheiro(p?.previsto)}</div>
      <div style={{ fontSize: 12.5, color: "#9AA0AA" }}>previsto · {p?.quantidade || 0} atendimento(s) · {duracaoTexto(p?.minutos || 0)}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <span style={s.chip("#0F2A1A", "#6FD69A")}>Recebido {dinheiro(p?.realizado)}</span>
        {Number(p?.cancelado) > 0 && <span style={s.chip("#1C2027", "#9AA0AA")}>Cancelado {dinheiro(p?.cancelado)}</span>}
        {Number(p?.descontos) > 0 && <span style={s.chip("#0F2B24", "#7CE0C4")}>Descontos {dinheiro(p?.descontos)}</span>}
      </div>
    </div>
  );

  return (
    <div style={s.page}>
      <div style={s.headerRow}>
        <div>
          <h1 style={s.title}>Financeiro</h1>
          <p style={s.subtitle}>Quanto deve entrar com os agendamentos (previsto) e quanto já foi concluído (recebido).</p>
        </div>
      </div>

      {erro && <div style={s.errorBox}>{erro}</div>}

      <div className="grade-responsiva" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 16 }}>
        <CardResumo titulo={`Hoje · ${dataBR(hoje)}`} p={dados?.hoje} destaque="#7CC4F0" />
        <CardResumo titulo={`Semana · ${dados ? `${dataBR(dados.semana.de).slice(0, 5)} a ${dataBR(dados.semana.ate).slice(0, 5)}` : ""}`} p={dados?.semana} destaque="#B79CF5" />
        <CardResumo titulo={`Mês atual · ${MESES[Number(hoje.slice(5, 7)) - 1]}`} p={dados?.mes} />
      </div>

      {assin && (
        <div style={{ ...s.card, marginBottom: 16, borderTop: "4px solid #B79CF5" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 16 }}>Assinaturas · {MESES[mesNum - 1]} {ano}</strong>
            <Link to="/assinantes?aba=mensalidades" style={{ ...s.linkBtn, textDecoration: "none" }}>Ver mensalidades →</Link>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <span style={s.chip("#0F2A1A", "#6FD69A")}>Recebido {dinheiro(assin.totais.recebido)}</span>
            <span style={s.chip("#132A3A", "#7CC4F0")}>A receber {dinheiro(assin.totais.aReceber)}</span>
            {assin.totais.atrasado > 0 && <span style={s.chip("#2E1212", "#F28B8B")}>Em atraso {dinheiro(assin.totais.atrasado)}</span>}
          </div>
          {assin.porDia.length > 0 && (
            <div style={{ display: "flex", gap: "6px 16px", flexWrap: "wrap", marginTop: 12, fontSize: 13, color: "#9AA0AA" }}>
              {assin.porDia.map((d) => (
                <span key={d.data}>
                  <strong style={{ color: "#D4D8DD" }}>{dataBR(d.data).slice(0, 5)}</strong>
                  {d.recebido > 0 && <span style={{ color: "#6FD69A" }}> · entrou {dinheiro(d.recebido)}</span>}
                  {d.aReceber > 0 && <span style={{ color: d.atrasado > 0 ? "#F28B8B" : "#7CC4F0" }}> · {d.atrasado > 0 ? "atrasado" : "a receber"} {dinheiro(d.aReceber)}</span>}
                </span>
              ))}
            </div>
          )}
          <p style={{ fontSize: 12, color: "#6E7482", margin: "10px 0 0" }}>O que entrou conta na data do pagamento; o que falta, no vencimento. Os atendimentos acima não incluem as mensalidades.</p>
        </div>
      )}

      <div style={{ ...s.card, marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <div>
            <strong style={{ fontSize: 16 }}>Dia a dia · {MESES[mesNum - 1]} {ano}</strong>
            {dados && (
              <div style={{ fontSize: 13, color: "#9AA0AA", marginTop: 2 }}>
                Previsto {dinheiro(dados.totais.previsto)} · recebido {dinheiro(dados.totais.realizado)} · {dados.totais.quantidade} atendimento(s) · ticket médio {dinheiro(dados.ticketMedio)}
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button style={s.btnSecondary} onClick={() => mudarMes(-1)}>‹</button>
            <button style={s.btnSecondary} onClick={() => setMes(hoje.slice(0, 7))}>Mês atual</button>
            <button style={s.btnSecondary} onClick={() => mudarMes(1)}>›</button>
          </div>
        </div>

        {!dados ? (
          <p style={{ color: "#6E7482" }}>Carregando...</p>
        ) : dados.porDia.length === 0 ? (
          <p style={{ color: "#6E7482" }}>Nenhum agendamento neste mês.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="tabela-compacta" style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Dia</th>
                  <th style={s.th}>Atend.</th>
                  <th style={{ ...s.th, width: "40%" }}>Previsto</th>
                  <th style={{ ...s.th, textAlign: "right" }}>Recebido</th>
                  <th className="esconde-celular" style={{ ...s.th, textAlign: "right" }}>Cancelado</th>
                  <th className="esconde-celular" style={{ ...s.th, textAlign: "right" }}>Descontos</th>
                </tr>
              </thead>
              <tbody>
                {dados.porDia.map((d) => (
                  <tr key={d.data} style={{ background: d.data === hoje ? "#0F2B24" : undefined }}>
                    <td style={s.td}>
                      <strong>{dataBR(d.data).slice(0, 5)}<span className="esconde-celular">{dataBR(d.data).slice(5)}</span></strong> <span style={{ color: "#6E7482", fontSize: 12 }}>{DIAS_CURTOS[diaSemana(d.data)]}</span>
                    </td>
                    <td style={s.td}>{d.quantidade}</td>
                    <td style={s.td}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div className="esconde-celular" style={{ flex: 1, height: 10, background: "#1C2027", borderRadius: 99, overflow: "hidden" }}>
                          <div style={{ width: `${(d.previsto / maxDia) * 100}%`, height: "100%", background: "linear-gradient(90deg, #7CE0C4, #49C2A0)" }} />
                        </div>
                        <strong className="valor-previsto" style={{ minWidth: 92, textAlign: "right", whiteSpace: "nowrap", marginLeft: "auto" }}>{dinheiro(d.previsto)}</strong>
                      </div>
                    </td>
                    <td style={{ ...s.td, textAlign: "right", color: "#6FD69A" }}>{dinheiro(d.realizado)}</td>
                    <td className="esconde-celular" style={{ ...s.td, textAlign: "right", color: "#9AA0AA" }}>{dinheiro(d.cancelado)}</td>
                    <td className="esconde-celular" style={{ ...s.td, textAlign: "right", color: "#7CE0C4" }}>{dinheiro(d.descontos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {dados?.porProfissional?.length > 0 && (
        <div style={{ ...s.card, marginBottom: 16 }}>
          <strong style={{ fontSize: 16 }}>Por profissional · {MESES[mesNum - 1]} {ano}</strong>
          <div style={{ overflowX: "auto", marginTop: 10 }}>
            <table className="tabela-compacta" style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Profissional</th>
                  <th style={s.th}>Atend.</th>
                  <th className="esconde-celular" style={s.th}>Horas</th>
                  <th style={{ ...s.th, textAlign: "right" }}>Previsto</th>
                  <th style={{ ...s.th, textAlign: "right" }}>Recebido</th>
                  <th className="esconde-celular" style={{ ...s.th, textAlign: "right" }}>Ticket médio</th>
                </tr>
              </thead>
              <tbody>
                {dados.porProfissional.map((p) => (
                  <tr key={p.nome}>
                    <td style={s.td}><strong>{p.nome}</strong></td>
                    <td style={s.td}>{p.quantidade}</td>
                    <td className="esconde-celular" style={s.td}>{duracaoTexto(p.minutos)}</td>
                    <td style={{ ...s.td, textAlign: "right" }}>{dinheiro(p.previsto)}</td>
                    <td style={{ ...s.td, textAlign: "right", color: "#6FD69A" }}>{dinheiro(p.realizado)}</td>
                    <td className="esconde-celular" style={{ ...s.td, textAlign: "right" }}>{dinheiro(p.quantidade ? p.previsto / p.quantidade : 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {dados?.servicosMaisVendidos?.length > 0 && (
        <div style={s.card}>
          <strong style={{ fontSize: 16 }}>Serviços mais agendados no mês</strong>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
            {dados.servicosMaisVendidos.map((x) => (
              <div key={x.nome} style={{ display: "flex", justifyContent: "space-between", fontSize: 14, borderBottom: "1px solid #1C2027", paddingBottom: 6 }}>
                <span>{x.nome}</span>
                <span style={{ color: "#9AA0AA" }}>
                  {x.quantidade}× · <strong style={{ color: "#E7E9EC" }}>{dinheiro(x.valor)}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
