import type { Metadata } from "next";
import { exigirDono } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { FormularioConfiguracoes, type Configuracoes } from "./formulario";

export const metadata: Metadata = { title: "Configurações" };

export default async function PaginaConfiguracoes() {
  await exigirDono();
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("configuracoes")
    .select(
      "margem_minima_pct, laser_largura_max_cm, laser_altura_max_cm, validade_padrao_dias, prazo_padrao_texto, observacoes_padrao, pdf_rodape, " +
        "msg_arte, msg_pronto_retirada, msg_pronto_instalacao, msg_instalacao, msg_entregue, armazenamento_limite_mb, " +
        "msg_cobranca, limite_mei, socios, tabela_balcao_id",
    )
    .eq("id", 1)
    .single<Omit<Configuracoes, "taxas">>();
  const { data: tabelas } = await supabase.from("tabelas_preco").select("id, nome, ativa").order("criado_em");
  const { data: taxas } = await supabase.from("taxas_maquininha").select("debito_pct, credito_vista_pct, credito_parcelado").eq("id", 1).maybeSingle();
  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">CADASTROS / SOMENTE DONOS</span>
          <h1>Configurações</h1>
          <p>Padrões do orçamento, do PDF, das mensagens, do financeiro (MEI, sócios e maquininha) e da máquina de laser.</p>
        </div>
      </div>
      {data ? (
        <FormularioConfiguracoes
          tabelas={(tabelas ?? []).filter((t) => t.ativa || t.id === data.tabela_balcao_id)}
          config={{ ...data, taxas: taxas ?? { debito_pct: null, credito_vista_pct: null, credito_parcelado: {} } }}
        />
      ) : <p className="alert">Configuração não encontrada. Rode a migração inicial.</p>}
    </>
  );
}
