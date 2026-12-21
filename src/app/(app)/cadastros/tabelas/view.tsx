"use client";

import { useEffect, useState } from "react";
import { useEnvio } from "@/components/useEnvio";
import { ErroCampo, Gaveta, iniciais } from "@/components/Gaveta";
import { Metricas } from "@/components/Metricas";
import type { EstadoForm } from "@/lib/acoes";
import { salvarTabela } from "./actions";

export type TabelaDTO = {
  id: string;
  nome: string;
  descricao: string;
  padrao: boolean;
  ativa: boolean;
  inclui_aplicacao: boolean;
  clientes: number;
};

export function TabelasView({ tabelas, dono }: { tabelas: TabelaDTO[]; dono: boolean }) {
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState("");
  const [aberta, setAberta] = useState<TabelaDTO | "nova" | null>(null);

  const filtradas = tabelas.filter(
    (t) =>
      `${t.nome} ${t.descricao}`.toLocaleLowerCase("pt-BR").includes(busca.toLocaleLowerCase("pt-BR")) &&
      (!situacao || t.ativa === (situacao === "ativa")),
  );

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">CADASTROS / ESTRATÉGIA COMERCIAL</span>
          <h1>Tabelas de preço</h1>
          <p>Organize condições comerciais para cada perfil de cliente.</p>
        </div>
        {dono && (
          <button className="primary" onClick={() => setAberta("nova")}>
            + Nova tabela
          </button>
        )}
      </div>
      <Metricas
        itens={[
          { titulo: "Tabelas cadastradas", valor: tabelas.length, descricao: "Condições comerciais", icone: "Cadastros", tint: "#f9e2ee", tone: "#b91d60" },
          { titulo: "Ativas", valor: tabelas.filter((t) => t.ativa).length, descricao: "Disponíveis para uso", icone: "Pedidos", tint: "#e1f2ec", tone: "#24734d" },
          { titulo: "Personalizadas", valor: tabelas.filter((t) => !t.padrao).length, descricao: "Condições especiais", icone: "Prospecção", tint: "#e9e4fa", tone: "#7050aa" },
          { titulo: "Inativas", valor: tabelas.filter((t) => !t.ativa).length, descricao: "Fora de uso", icone: "Orçamentos", tint: "#fff0df", tone: "#a65b13" },
        ]}
      />
      <section className="surface clienttable">
        <div className="clienttools">
          <h2>Condições comerciais</h2>
          <input aria-label="Buscar tabela" placeholder="Buscar tabela..." value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select aria-label="Filtrar por situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
            <option value="">Todas as situações</option>
            <option value="ativa">Ativas</option>
            <option value="inativa">Inativas</option>
          </select>
        </div>
        <div className="tablewrap">
          <table className="ctable">
            <thead>
              <tr>
                <th>Tabela de preço</th>
                <th>Descrição</th>
                <th>Tipo</th>
                <th>Clientes</th>
                <th>Situação</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((t) => (
                <tr key={t.id} className={t.ativa ? undefined : "inactive"}>
                  <td>
                    <div className="clientname">
                      <span className="clientavatar">{iniciais(t.nome, "letras")}</span>
                      <div>
                        <strong>{t.nome}</strong>
                        <small>TB-{t.id.slice(0, 6).toUpperCase()}</small>
                      </div>
                    </div>
                  </td>
                  <td>{t.descricao || "—"}</td>
                  <td>{t.padrao ? "Padrão" : "Personalizada"}</td>
                  <td>{t.clientes}</td>
                  <td>
                    <span className="pricepill">{t.ativa ? "Ativa" : "Inativa"}</span>
                  </td>
                  <td>
                    <button className="editclient" onClick={() => setAberta(t)}>
                      {dono ? "Editar" : "Consultar"}
                    </button>
                  </td>
                </tr>
              ))}
              {filtradas.length === 0 && (
                <tr>
                  <td colSpan={6}>Nenhuma tabela encontrada.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="clientfoot">
          {filtradas.length} de {tabelas.length} tabelas
        </div>
      </section>
      <div className="panel">
        <h2>Como funciona a precificação</h2>
        <p>
          Vincule uma tabela ao cliente e defina os preços de cada produto para essa condição comercial. O orçamento
          usa os preços da tabela vinculada. Uma tabela nova não define preços automaticamente: produto sem preço nela
          não entra no orçamento.
        </p>
      </div>
      <Gaveta aberta={aberta !== null} aoFechar={() => setAberta(null)} rotulo="Tabela de preço">
        {aberta !== null && (
          <FormularioTabela
            key={aberta === "nova" ? "nova" : aberta.id}
            tabela={aberta === "nova" ? null : aberta}
            dono={dono}
            aoFechar={() => setAberta(null)}
          />
        )}
      </Gaveta>
    </>
  );
}

function FormularioTabela({ tabela, dono, aoFechar }: { tabela: TabelaDTO | null; dono: boolean; aoFechar: () => void }) {
  const [estado, acao, enviando] = useEnvio<EstadoForm>(salvarTabela, {});
  useEffect(() => {
    if (estado.ok) aoFechar();
  }, [estado, aoFechar]);

  return (
    <form className="clientform" onSubmit={acao}>
      <div className="formtop">
        <div>
          <span className="eyebrow">CONDIÇÕES COMERCIAIS</span>
          <h2>{dono ? (tabela ? "Editar tabela" : "Nova tabela") : "Consultar tabela"}</h2>
        </div>
        <button type="button" className="editclient" aria-label="Fechar" onClick={aoFechar}>
          ✕
        </button>
      </div>
      <input type="hidden" name="id" value={tabela?.id ?? ""} />
      <label>
        Nome da tabela *
        <input name="nome" required maxLength={100} defaultValue={tabela?.nome} disabled={!dono} />
        <ErroCampo campos={estado.campos} nome="nome" />
      </label>
      <label>
        Descrição
        <textarea name="descricao" rows={4} maxLength={500} defaultValue={tabela?.descricao} disabled={!dono} />
      </label>
      <label>
        Situação
        <select name="ativa" defaultValue={tabela?.ativa === false ? "false" : "true"} disabled={!dono}>
          <option value="true">Ativa</option>
          <option value="false">Inativa</option>
        </select>
      </label>
      <label className="check">
        <input type="checkbox" name="inclui_aplicacao" value="true" defaultChecked={tabela?.inclui_aplicacao ?? false} disabled={!dono} />
        O preço desta tabela já inclui a aplicação
      </label>
      <span className="hint">
        No orçamento, a aplicação entra com R$ 0,00 para o cliente e o custo do instalador entra no lucro. Nas outras tabelas, a aplicação não é
        oferecida: troque para a tabela com aplicação.
      </span>
      <div className="formnote">
        Os preços são definidos por produto. Inativar impede novos vínculos de clientes sem apagar o histórico.
        {tabela && tabela.clientes > 0 && ` Hoje ${tabela.clientes} cliente(s) ativo(s) usam esta tabela.`}
      </div>
      {estado.erro && <div className="formerror" role="alert">{estado.erro}</div>}
      <div className="formactions">
        <button type="button" className="editclient" onClick={aoFechar}>
          {dono ? "Cancelar" : "Fechar"}
        </button>
        {dono && (
          <button className="primary" type="submit" disabled={enviando}>
            {enviando ? "Salvando…" : "Salvar tabela"}
          </button>
        )}
      </div>
    </form>
  );
}
