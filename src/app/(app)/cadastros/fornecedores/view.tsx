"use client";

import { useEffect, useState } from "react";
import { ErroCampo, Gaveta, iniciais } from "@/components/Gaveta";
import { Metricas } from "@/components/Metricas";
import { useEnvio } from "@/components/useEnvio";
import type { EstadoForm } from "@/lib/acoes";
import { paraCampo } from "@/lib/dinheiro";
import { salvarFornecedor } from "./actions";
import { CATEGORIAS, PAGAMENTOS, rotuloPagamento } from "./opcoes";

export type FornecedorDTO = {
  id: string;
  nome: string;
  whatsapp: string | null;
  categoria: string;
  fornece: string;
  prazo_dias_uteis: number | null;
  forma_pagamento: string | null;
  observacoes: string | null;
  ativo: boolean;
  custos?: { preco_minuto_corte: number | null; frete_padrao: number | null };
};

export function FornecedoresView({ fornecedores, dono }: { fornecedores: FornecedorDTO[]; dono: boolean }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const [aberto, setAberto] = useState<FornecedorDTO | "novo" | null>(null);

  const termo = busca.toLocaleLowerCase("pt-BR");
  const filtrados = fornecedores.filter(
    (f) =>
      (!filtro || f.categoria === filtro) &&
      [f.nome, f.whatsapp, f.fornece].some((v) => (v ?? "").toLocaleLowerCase("pt-BR").includes(termo)),
  );

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">CADASTROS / REDE DE PARCEIROS</span>
          <h1>Fornecedores</h1>
          <p>Centralize contatos, materiais, serviços terceirizados e condições de fornecimento.</p>
        </div>
        {dono && (
          <button className="primary" onClick={() => setAberto("novo")}>
            + Novo fornecedor
          </button>
        )}
      </div>
      <Metricas
        itens={[
          { titulo: "Fornecedores", valor: fornecedores.length, descricao: "Rede de parceiros", icone: "Terceirizados", tint: "#f9e2ee", tone: "#b91d60" },
          { titulo: "Terceirização", valor: fornecedores.filter((f) => f.categoria === CATEGORIAS[0]).length, descricao: "Impressão externa", icone: "Produção", tint: "#e9e4fa", tone: "#7050aa" },
          { titulo: "Insumos", valor: fornecedores.filter((f) => f.categoria === CATEGORIAS[1]).length, descricao: "Materiais de produção", icone: "Pedidos", tint: "#fff0df", tone: "#a65b13" },
          { titulo: "Com prazo definido", valor: fornecedores.filter((f) => f.prazo_dias_uteis !== null).length, descricao: "Planejamento de entregas", icone: "Cadastros", tint: "#e1f2ec", tone: "#24734d" },
        ]}
      />
      <section className="surface clienttable">
        <div className="clienttools">
          <h2>Rede de fornecedores</h2>
          <input
            aria-label="Buscar fornecedores"
            placeholder="Buscar nome, material ou serviço"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <select aria-label="Filtrar por categoria" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="">Todas as categorias</option>
            {CATEGORIAS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="tablewrap">
          <table className="ctable">
            <thead>
              <tr>
                <th>Fornecedor</th>
                <th>WhatsApp</th>
                <th>O que fornece</th>
                <th>Prazo</th>
                <th>Pagamento</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((f) => (
                <tr key={f.id} className={f.ativo ? undefined : "inactive"}>
                  <td>
                    <div className="clientname">
                      <span className="clientavatar">{iniciais(f.nome)}</span>
                      <div>
                        <strong>{f.nome}</strong>
                        <small>
                          {f.categoria}
                          {!f.ativo && " · Inativo"}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>{f.whatsapp || "Não informado"}</td>
                  <td>{f.fornece}</td>
                  <td>{f.prazo_dias_uteis !== null ? `${f.prazo_dias_uteis} dia(s) úteis` : "A combinar"}</td>
                  <td>
                    <span className="pricepill">{rotuloPagamento(f.forma_pagamento)}</span>
                  </td>
                  <td>
                    <button className="editclient" onClick={() => setAberto(f)}>
                      {dono ? "Editar" : "Consultar"}
                    </button>
                  </td>
                </tr>
              ))}
              {filtrados.length === 0 && (
                <tr>
                  <td colSpan={6}>Nenhum fornecedor encontrado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="clientfoot">
          {filtrados.length} de {fornecedores.length} fornecedores
        </div>
      </section>
      <div className="panel">
        <h2>Integração com produtos e terceirizados</h2>
        <p>
          Os fornecedores ficam disponíveis no cadastro de produtos, com custo e larguras de bobina próprios.
          {dono ? "" : " Alterações em fornecedores são reservadas aos donos."}
        </p>
      </div>
      <Gaveta aberta={aberto !== null} aoFechar={() => setAberto(null)} rotulo="Cadastro de fornecedor">
        {aberto !== null && (
          <FormularioFornecedor
            key={aberto === "novo" ? "novo" : aberto.id}
            fornecedor={aberto === "novo" ? null : aberto}
            dono={dono}
            aoFechar={() => setAberto(null)}
          />
        )}
      </Gaveta>
    </>
  );
}

function FormularioFornecedor({
  fornecedor,
  dono,
  aoFechar,
}: {
  fornecedor: FornecedorDTO | null;
  dono: boolean;
  aoFechar: () => void;
}) {
  const [estado, acao, enviando] = useEnvio<EstadoForm>(salvarFornecedor, {});
  useEffect(() => {
    if (estado.ok) aoFechar();
  }, [estado, aoFechar]);
  const f = fornecedor;

  return (
    <form className="clientform" onSubmit={acao}>
      <div className="formhead">
        <h2>{!dono ? "Consultar fornecedor" : f ? "Editar fornecedor" : "Novo fornecedor"}</h2>
        <button type="button" aria-label="Fechar" onClick={aoFechar}>
          ✕
        </button>
      </div>
      <p style={{ margin: 0, color: "#827784" }}>Dados do parceiro e condições de fornecimento.</p>
      <input type="hidden" name="id" value={f?.id ?? ""} />
      <fieldset disabled={!dono} style={{ border: 0, padding: 0, display: "contents" }}>
        <label>
          Nome / Razão social
          <input name="nome" required maxLength={200} defaultValue={f?.nome} placeholder="Nome do fornecedor" />
          <ErroCampo campos={estado.campos} nome="nome" />
        </label>
        <label>
          WhatsApp
          <input name="whatsapp" type="tel" maxLength={30} defaultValue={f?.whatsapp ?? ""} placeholder="(79) 99999-9999" />
        </label>
        <label>
          Categoria
          <select name="categoria" required defaultValue={f?.categoria ?? ""}>
            <option value="">Selecione</option>
            {CATEGORIAS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <ErroCampo campos={estado.campos} nome="categoria" />
        </label>
        <label>
          O que fornece
          <textarea name="fornece" required rows={3} maxLength={500} defaultValue={f?.fornece} placeholder="Materiais ou serviços fornecidos" />
          <ErroCampo campos={estado.campos} nome="fornece" />
        </label>
        <div className="pair">
          <label>
            Prazo (dias úteis)
            <input name="prazo_dias_uteis" type="number" min={0} max={365} step={1} defaultValue={f?.prazo_dias_uteis ?? ""} placeholder="A combinar" />
            <ErroCampo campos={estado.campos} nome="prazo_dias_uteis" />
          </label>
          <label>
            Forma de pagamento
            <select name="forma_pagamento" defaultValue={f?.forma_pagamento ?? ""}>
              <option value="">Selecione</option>
              {PAGAMENTOS.map((p) => (
                <option key={p.valor} value={p.valor}>
                  {p.rotulo}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="formnote">
          O prazo informado servirá de referência para planejar pedidos terceirizados. Zero significa entrega no mesmo dia.
        </div>
        {dono && (
          <fieldset>
            <legend>Custos (visível só para donos)</legend>
            <div className="pair">
              <label>
                Preço do minuto de corte (R$)
                <input
                  name="preco_minuto_corte"
                  inputMode="decimal"
                  defaultValue={paraCampo(f?.custos?.preco_minuto_corte, 4)}
                  placeholder="Opcional"
                />
                <span className="hint">Fornecedores de corte a laser.</span>
                <ErroCampo campos={estado.campos} nome="preco_minuto_corte" />
              </label>
              <label>
                Frete padrão (R$)
                <input name="frete_padrao" inputMode="decimal" defaultValue={paraCampo(f?.custos?.frete_padrao)} placeholder="Opcional" />
                <span className="hint">Somado ao custo dos pedidos deste fornecedor.</span>
                <ErroCampo campos={estado.campos} nome="frete_padrao" />
              </label>
            </div>
          </fieldset>
        )}
        <label>
          Observações
          <textarea
            name="observacoes"
            rows={4}
            maxLength={2000}
            defaultValue={f?.observacoes ?? ""}
            placeholder="Condições, horários e detalhes de entrega"
          />
        </label>
        <label>
          Situação
          <select name="ativo" defaultValue={f?.ativo === false ? "false" : "true"}>
            <option value="true">Ativo</option>
            <option value="false">Inativo</option>
          </select>
        </label>
      </fieldset>
      {estado.erro && <div className="formerror" role="alert">{estado.erro}</div>}
      <div className="formactions">
        <button type="button" className="editclient" onClick={aoFechar}>
          {dono ? "Cancelar" : "Fechar"}
        </button>
        {dono && (
          <button className="primary" type="submit" disabled={enviando}>
            {enviando ? "Salvando…" : "Salvar fornecedor"}
          </button>
        )}
      </div>
    </form>
  );
}
