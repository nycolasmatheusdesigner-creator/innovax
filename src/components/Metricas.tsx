import { Icone, type NomeIcone } from "@/components/icones";

export type Metrica = {
  titulo: string;
  valor: number;
  descricao: string;
  icone: NomeIcone;
  tint: string;
  tone: string;
};

export function Metricas({ itens }: { itens: Metrica[] }) {
  return (
    <div className="metrics clientstats">
      {itens.map((m) => (
        <div key={m.titulo} className="metric" style={{ "--tint": m.tint, "--tone": m.tone } as React.CSSProperties}>
          <Icone nome={m.icone} />
          <small>{m.titulo}</small>
          <strong>{m.valor}</strong>
          <span>{m.descricao}</span>
        </div>
      ))}
    </div>
  );
}
