"use client";

import { useEffect, useState } from "react";
import { useEnvio } from "@/components/useEnvio";
import { ErroCampo, Gaveta, iniciais } from "@/components/Gaveta";
import { Metricas } from "@/components/Metricas";
import type { EstadoForm } from "@/lib/acoes";
import { salvarCliente } from "./actions";
import { ORIGENS } from "./origens";

export type ClienteDTO = {
  id: string;
  nome: string;
  whatsapp: string | null;
  cpf_cnpj: string | null;
  endereco: string | null;
  tabela_preco_id: string;
  origem: string | null;
  observacoes: string | null;
  ativo: boolean;
};
type TabelaResumo = { id: string; nome: string; ativa: boolean };

export function ClientesView({ clientes, tabelas }: { clientes: ClienteDTO[]; tabelas: TabelaResumo[] }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const [aberto, setAberto] = useState<ClienteDTO | "novo" | null>(null);

  const nomeTabela = new Map(tabelas.map((t) => [t.id, t.nome]));
  const revenda = tabelas.find((t) => t.nome === "Revenda")?.id;
  const finais = new Set(tabelas.filter((t) => t.nome.startsWith("Cliente final")).map((t) => t.id));
  const termo = busca.toLocaleLowerCase("pt-BR");
  const filtrados = clientes.filter(
    (c) =>
      (!filtro || c.tabela_preco_id === filtro) &&
      [c.nome, c.whatsapp, c.cpf_cnpj].some((v) => (v ?? "").toLocaleLowerCase("pt-BR").includes(termo)),
  );

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">CADASTROS / RELACIONAMENTO</span>
          <h1>Clientes</h1>
          <p>Organize sua carteira e mantenha as condições comerciais de cada cliente sempre atualizadas.</p>
        </div>
        <button className="primary" onClick={() => setAberto("novo")}>
          + Novo cliente
        </button>
      </div>
      <Metricas
        itens={[
          { titulo: "Clientes cadastrados", valor: clientes.length, descricao: "Carteira de clientes", icone: "Cadastros", tint: "#f9e2ee", tone: "#b91d60" },
          { titulo: "Revenda", valor: clientes.filter((c) => c.tabela_preco_id === revenda).length, descricao: "Parceiros comerciais", icone: "Cadastros", tint: "#f9e2ee", tone: "#b91d60" },
          { titulo: "Clientes finais", valor: clientes.filter((c) => finais.has(c.tabela_preco_id)).length, descricao: "Atendimento direto", icone: "Cadastros", tint: "#f9e2ee", tone: "#b91d60" },
          { titulo: "Tabelas de preço", valor: tabelas.filter((t) => t.ativa).length, descricao: "Condições comerciais", icone: "Cadastros", tint: "#f9e2ee", tone: "#b91d60" },
        ]}
      />
      <section className="surface clienttable">
        <div className="clienttools">
          <h2>Carteira de clientes</h2>
          <input
            aria-label="Buscar clientes"
            placeholder="Buscar nome, WhatsApp ou CPF/CNPJ"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <select aria-label="Filtrar por tabela de preço" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="">Todas as tabelas de preço</option>
            {tabelas.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="tablewrap">
          <table className="ctable">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>WhatsApp</th>
                <th>Tabela de preço</th>
                <th>Origem</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((c) => (
                <tr key={c.id} className={c.ativo ? undefined : "inactive"}>
                  <td>
                    <div className="clientname">
                      <span className="clientavatar">{iniciais(c.nome)}</span>
                      <div>
                        <strong>{c.nome}</strong>
                        <small>
                          {c.endereco || "Endereço não informado"}
                          {!c.ativo && " · Inativo"}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>{c.whatsapp || "Não informado"}</td>
                  <td>
                    <span className="pricepill">{nomeTabela.get(c.tabela_preco_id) ?? "—"}</span>
                  </td>
                  <td>{c.origem || "—"}</td>
                  <td>
                    <button className="editclient" onClick={() => setAberto(c)}>
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
              {filtrados.length === 0 && (
                <tr>
                  <td colSpan={5}>Nenhum cliente encontrado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="clientfoot">
          {filtrados.length} de {clientes.length} clientes
        </div>
      </section>
      <Gaveta aberta={aberto !== null} aoFechar={() => setAberto(null)} rotulo="Cadastro de cliente">
        {aberto !== null && (
          <FormularioCliente
            key={aberto === "novo" ? "novo" : aberto.id}
            cliente={aberto === "novo" ? null : aberto}
            tabelas={tabelas}
            aoFechar={() => setAberto(null)}
          />
        )}
      </Gaveta>
    </>
  );
}

function FormularioCliente({
  cliente,
  tabelas,
  aoFechar,
}: {
  cliente: ClienteDTO | null;
  tabelas: TabelaResumo[];
  aoFechar: () => void;
}) {
  const [estado, acao, enviando] = useEnvio<EstadoForm>(salvarCliente, {});
  useEffect(() => {
    if (estado.ok) aoFechar();
  }, [estado, aoFechar]);

  // Tabela inativa só aparece se já estiver vinculada a este cliente.
  const opcoes = tabelas.filter((t) => t.ativa || t.id === cliente?.tabela_preco_id);

  return (
    <form className="clientform" onSubmit={acao}>
      <div className="formhead">
        <h2>{cliente ? "Editar cliente" : "Novo cliente"}</h2>
        <button type="button" aria-label="Fechar" onClick={aoFechar}>
          ✕
        </button>
      </div>
      <p style={{ margin: 0, color: "#827784" }}>Dados cadastrais e condições comerciais.</p>
      <input type="hidden" name="id" value={cliente?.id ?? ""} />
      <label>
        Nome / Razão social
        <input name="nome" required maxLength={200} defaultValue={cliente?.nome} placeholder="Nome do cliente" />
        <ErroCampo campos={estado.campos} nome="nome" />
      </label>
      <div className="pair">
        <label>
          WhatsApp
          <input name="whatsapp" type="tel" maxLength={30} defaultValue={cliente?.whatsapp ?? ""} placeholder="(79) 99999-9999" />
        </label>
        <label>
          CPF/CNPJ
          <input name="cpf_cnpj" maxLength={30} defaultValue={cliente?.cpf_cnpj ?? ""} placeholder="CPF ou CNPJ" />
        </label>
      </div>
      <label>
        Endereço
        <input name="endereco" maxLength={300} defaultValue={cliente?.endereco ?? ""} placeholder="Rua, número, bairro, cidade e UF" />
      </label>
      <label>
        Tabela de preço
        <select name="tabela_preco_id" required defaultValue={cliente?.tabela_preco_id ?? ""}>
          <option value="">Selecione a tabela</option>
          {opcoes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
              {!t.ativa && " (inativa)"}
            </option>
          ))}
        </select>
        <ErroCampo campos={estado.campos} nome="tabela_preco_id" />
      </label>
      <div className="formnote">A tabela selecionada será utilizada automaticamente nos novos orçamentos deste cliente.</div>
      <label>
        Origem
        <select name="origem" defaultValue={cliente?.origem ?? ""}>
          <option value="">Selecione</option>
          {ORIGENS.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </label>
      <label>
        Observações
        <textarea
          name="observacoes"
          rows={4}
          maxLength={2000}
          defaultValue={cliente?.observacoes ?? ""}
          placeholder="Preferências e informações adicionais"
        />
      </label>
      <label>
        Situação
        <select name="ativo" defaultValue={cliente?.ativo === false ? "false" : "true"}>
          <option value="true">Ativo</option>
          <option value="false">Inativo</option>
        </select>
      </label>
      {estado.erro && <div className="formerror" role="alert">{estado.erro}</div>}
      <div className="formactions">
        <button type="button" className="editclient" onClick={aoFechar}>
          Cancelar
        </button>
        <button className="primary" type="submit" disabled={enviando}>
          {enviando ? "Salvando…" : "Salvar cliente"}
        </button>
      </div>
    </form>
  );
}
