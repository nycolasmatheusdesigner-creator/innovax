"use client";

import { useState } from "react";
import { brl, mesCurto, nomeMes } from "@/lib/financeiro/textos";

// Cores validadas (dataviz): magenta e azul passam nas checagens de daltonismo e contraste.
const COR = { entradas: "#b91d60", saidas: "#2f6fb0" } as const;
const L = 720;
const A = 240;
const M = { topo: 16, dir: 78, base: 28, esq: 80 };

function teto(v: number) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p) * p;
}

function curto(v: number) {
  if (v >= 1000) return `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `R$ ${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
}

export function FluxoCaixa({ dados }: { dados: { mes: string; entradas: number; saidas: number }[] }) {
  const [foco, setFoco] = useState<number | null>(null);
  const max = teto(Math.max(...dados.flatMap((d) => [Number(d.entradas), Number(d.saidas)]), 0));
  const larg = L - M.esq - M.dir;
  const alt = A - M.topo - M.base;
  const x = (i: number) => M.esq + (dados.length > 1 ? (i / (dados.length - 1)) * larg : larg / 2);
  const y = (v: number) => M.topo + alt - (Number(v) / max) * alt;
  const linha = (k: "entradas" | "saidas") => dados.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join(" ");
  const ultimo = dados.length - 1;
  const fimE = y(dados[ultimo]?.entradas ?? 0);
  const fimS = y(dados[ultimo]?.saidas ?? 0);
  // Rótulos das pontas afastados para não colidir.
  const separa = Math.abs(fimE - fimS) < 14 ? (14 - Math.abs(fimE - fimS)) / 2 : 0;
  const rotE = fimE <= fimS ? fimE - separa : fimE + separa;
  const rotS = fimE <= fimS ? fimS + separa : fimS - separa;
  const d = foco === null ? null : dados[foco];

  return (
    <div className="fchart">
      <div className="flegenda" aria-hidden="true">
        <span>
          <i style={{ background: COR.entradas }} />
          Entrou (já sem a taxa do cartão)
        </span>
        <span>
          <i style={{ background: COR.saidas }} />
          Saiu (fornecedores, despesas e retiradas)
        </span>
      </div>
      <svg
        viewBox={`0 0 ${L} ${A}`}
        role="img"
        aria-label="Fluxo de caixa dos últimos 12 meses: entradas e saídas por mês. A tabela abaixo traz os valores."
        onMouseLeave={() => setFoco(null)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line className="grade" x1={M.esq} x2={L - M.dir} y1={y(max * f)} y2={y(max * f)} />
            <text className="eixo" x={M.esq - 8} y={y(max * f) + 4} textAnchor="end">
              {curto(max * f)}
            </text>
          </g>
        ))}
        {dados.map((p, i) => (
          <text key={p.mes} className={`eixo${(dados.length - 1 - i) % 2 ? " alt" : ""}`} x={x(i)} y={A - 8} textAnchor="middle">
            {mesCurto(p.mes)}
          </text>
        ))}
        {foco !== null && <line x1={x(foco)} x2={x(foco)} y1={M.topo} y2={M.topo + alt} stroke="#827784" strokeDasharray="3 3" />}
        <path d={linha("saidas")} fill="none" stroke={COR.saidas} strokeWidth={2} strokeLinejoin="round" />
        <path d={linha("entradas")} fill="none" stroke={COR.entradas} strokeWidth={2} strokeLinejoin="round" />
        {(["saidas", "entradas"] as const).map((k) =>
          dados.map((p, i) =>
            foco === i || i === ultimo ? <circle key={`${k}${i}`} cx={x(i)} cy={y(p[k])} r={4.5} fill={COR[k]} stroke="#fff" strokeWidth={2} /> : null,
          ),
        )}
        <text className="rot" x={x(ultimo) + 10} y={rotE + 4}>
          Entrou
        </text>
        <text className="rot" x={x(ultimo) + 10} y={rotS + 4}>
          Saiu
        </text>
        {dados.map((p, i) => (
          <rect
            key={`alvo${p.mes}`}
            x={x(i) - larg / Math.max(1, dados.length - 1) / 2}
            y={M.topo}
            width={larg / Math.max(1, dados.length - 1)}
            height={alt}
            fill="transparent"
            onMouseEnter={() => setFoco(i)}
            onTouchStart={() => setFoco(i)}
          />
        ))}
      </svg>
      {d && foco !== null && (
        <div className="ftip" style={{ left: `${(x(foco) / L) * 100}%`, top: `${(Math.min(y(d.entradas), y(d.saidas)) / A) * 100}%` }}>
          <b>{nomeMes(d.mes)}</b>
          <span>
            <i style={{ background: COR.entradas }} />
            Entrou {brl(d.entradas)}
          </span>
          <span>
            <i style={{ background: COR.saidas }} />
            Saiu {brl(d.saidas)}
          </span>
          <span>Sobrou {brl(Number(d.entradas) - Number(d.saidas))}</span>
        </div>
      )}
      <details className="ftabela">
        <summary>Ver os valores em tabela</summary>
        <table>
          <thead>
            <tr>
              <th>Mês</th>
              <th>Entrou</th>
              <th>Saiu</th>
              <th>Sobrou</th>
            </tr>
          </thead>
          <tbody>
            {dados.map((p) => (
              <tr key={p.mes}>
                <td>{mesCurto(p.mes)}</td>
                <td>{brl(p.entradas)}</td>
                <td>{brl(p.saidas)}</td>
                <td>{brl(Number(p.entradas) - Number(p.saidas))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
