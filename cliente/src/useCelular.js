import { useEffect, useState } from "react";

// true em telas estreitas (celular e tablet em pé). Atualiza ao girar a tela.
const CONSULTA = "(max-width: 860px)";

export default function useCelular() {
  const [celular, setCelular] = useState(() => typeof window !== "undefined" && window.matchMedia(CONSULTA).matches);
  useEffect(() => {
    const mq = window.matchMedia(CONSULTA);
    const mudou = () => setCelular(mq.matches);
    mq.addEventListener("change", mudou);
    return () => mq.removeEventListener("change", mudou);
  }, []);
  return celular;
}
