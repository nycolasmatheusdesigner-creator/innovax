import "../cadastros/cadastros.css";
import "../orcamentos/orcamentos.css";
import "./pedidos.css";
import "../financeiro/financeiro.css";

export default function LayoutPedidos({ children }: LayoutProps<"/pedidos">) {
  return children;
}
