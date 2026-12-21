"use client";

import { ErroCampo } from "@/components/Gaveta";
import { useEnvio } from "@/components/useEnvio";
import type { EstadoForm } from "@/lib/acoes";
import { paraCampo } from "@/lib/dinheiro";
import { PARCELAS_CREDITO } from "@/lib/financeiro/textos";
import { salvarConfiguracoes } from "./actions";

export type Configuracoes = {
  margem_minima_pct: number;
  laser_largura_max_cm: number;
  laser_altura_max_cm: number;
  validade_padrao_dias: number;
  prazo_padrao_texto: string;
  observacoes_padrao: string;
  pdf_rodape: string;
  msg_arte: string;
  msg_pronto_retirada: string;
  msg_pronto_instalacao: string;
  msg_instalacao: string;
  msg_entregue: string;
  armazenamento_limite_mb: number;
  msg_cobranca: string;
  limite_mei: number;
  socios: string[];
  tabela_balcao_id: string | null;
  taxas: { debito_pct: number | null; credito_vista_pct: number | null; credito_parcelado: Record<string, number> };
};

const MENSAGENS: [keyof Configuracoes, string][] = [
  ["msg_arte", "Arte para aprovação"],
  ["msg_pronto_retirada", "Pronto para retirada"],
  ["msg_pronto_instalacao", "Pronto, com instalação"],
  ["msg_instalacao", "Instalação marcada"],
  ["msg_entregue", "Entregue (pede avaliação)"],
  ["msg_cobranca", "Cobrança de parcela (use também {valor})"],
];

export function FormularioConfiguracoes({ config, tabelas }: { config: Configuracoes; tabelas: { id: string; nome: string }[] }) {
  const [estado, acao, enviando] = useEnvio<EstadoForm>(salvarConfiguracoes, {});
  return (
    <form className="surface clientform configform" onSubmit={acao}>
      <h3>Orçamento e PDF</h3>
      <div className="pair">
        <label>
          Validade padrão (dias)
          <input name="validade_padrao_dias" inputMode="numeric" required defaultValue={config.validade_padrao_dias} />
          <ErroCampo campos={estado.campos} nome="validade_padrao_dias" />
        </label>
        <label>
          Margem mínima (%)
          <input name="margem_minima_pct" inputMode="decimal" required defaultValue={paraCampo(config.margem_minima_pct)} />
          <ErroCampo campos={estado.campos} nome="margem_minima_pct" />
        </label>
      </div>
      <label>
        Texto padrão do prazo de entrega
        <input name="prazo_padrao_texto" required maxLength={300} defaultValue={config.prazo_padrao_texto} />
        <span className="hint">Use {"{dias}"} onde entra o número de dias úteis digitado no orçamento. Sem número, o PDF mostra “Prazo a combinar.”</span>
        <ErroCampo campos={estado.campos} nome="prazo_padrao_texto" />
      </label>
      <label>
        Observações padrão (saem no PDF de todo orçamento novo)
        <textarea name="observacoes_padrao" rows={3} maxLength={2000} defaultValue={config.observacoes_padrao} />
        <ErroCampo campos={estado.campos} nome="observacoes_padrao" />
      </label>
      <label>
        Rodapé do PDF
        <input name="pdf_rodape" required maxLength={200} defaultValue={config.pdf_rodape} />
        <span className="hint">Ex.: Comunicação visual | Simão Dias - SE | WhatsApp (79) 9xxxx-xxxx | @innovax_grafica</span>
        <ErroCampo campos={estado.campos} nome="pdf_rodape" />
      </label>
      <h3>Mensagens do pedido (WhatsApp)</h3>
      <span className="hint">
        Use {"{cliente}"} (primeiro nome), {"{numero}"} (número do pedido) e {"{data}"} (data e hora da instalação). A atendente só aperta enviar.
      </span>
      {MENSAGENS.map(([nome, rotulo]) => (
        <label key={nome}>
          {rotulo}
          <textarea name={nome} rows={2} required maxLength={1000} defaultValue={String(config[nome])} />
          <ErroCampo campos={estado.campos} nome={nome} />
        </label>
      ))}
      <h3>Financeiro</h3>
      <div className="pair">
        <label>
          Limite anual do MEI (R$)
          <input name="limite_mei" inputMode="decimal" required defaultValue={paraCampo(config.limite_mei)} />
          <span className="hint">Confira o valor vigente com o contador. O financeiro avisa quando o vendido no ano passa de 80%.</span>
          <ErroCampo campos={estado.campos} nome="limite_mei" />
        </label>
        <label>
          Sócios (separados por vírgula)
          <input name="socios" required defaultValue={config.socios.join(", ")} />
          <span className="hint">Aparecem na “Retirada dos sócios”.</span>
          <ErroCampo campos={estado.campos} nome="socios" />
        </label>
      </div>
      <h3>Venda rápida (balcão)</h3>
      <label>
        Tabela de preço do balcão
        <select name="tabela_balcao_id" required defaultValue={config.tabela_balcao_id ?? ""}>
          <option value="" disabled>
            Escolha a tabela
          </option>
          {tabelas.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </select>
        <span className="hint">Preço usado para quem não tem cadastro (Consumidor final). Cliente cadastrado usa a tabela dele quando o serviço tem preço nela.</span>
        <ErroCampo campos={estado.campos} nome="tabela_balcao_id" />
      </label>
      <h3>Taxas da maquininha (%)</h3>
      <span className="hint">Deixe em branco o que ainda não sabe. Cada recebimento no cartão guarda a taxa do dia e desconta do lucro do pedido.</span>
      <div className="pair">
        <label>
          Débito
          <input name="debito_pct" inputMode="decimal" placeholder="Ex.: 1,99" defaultValue={paraCampo(config.taxas.debito_pct, 3)} />
          <ErroCampo campos={estado.campos} nome="debito_pct" />
        </label>
        <label>
          Crédito à vista
          <input name="credito_vista_pct" inputMode="decimal" placeholder="Ex.: 3,49" defaultValue={paraCampo(config.taxas.credito_vista_pct, 3)} />
          <ErroCampo campos={estado.campos} nome="credito_vista_pct" />
        </label>
      </div>
      <div className="qextras" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(110px,1fr))" }}>
        {PARCELAS_CREDITO.map((n) => (
          <label key={n} style={{ display: "grid", gap: 4 }}>
            Crédito {n}x
            <input name={`credito_${n}`} inputMode="decimal" defaultValue={paraCampo(config.taxas.credito_parcelado?.[String(n)], 3)} />
            <ErroCampo campos={estado.campos} nome={`credito_${n}`} />
          </label>
        ))}
      </div>
      <h3>Armazenamento de arquivos</h3>
      <label>
        Limite do plano do Supabase (MB)
        <input name="armazenamento_limite_mb" inputMode="numeric" required defaultValue={config.armazenamento_limite_mb} />
        <span className="hint">Plano grátis: 1024 MB (1 GB). Mude se contratar mais espaço. O painel mostra quanto já foi usado.</span>
        <ErroCampo campos={estado.campos} nome="armazenamento_limite_mb" />
      </label>
      <h3>Máquina de corte a laser</h3>
      <div className="pair">
        <label>
          Largura máxima (cm)
          <input name="laser_largura_max_cm" inputMode="decimal" required defaultValue={paraCampo(config.laser_largura_max_cm)} />
          <ErroCampo campos={estado.campos} nome="laser_largura_max_cm" />
        </label>
        <label>
          Altura máxima (cm)
          <input name="laser_altura_max_cm" inputMode="decimal" required defaultValue={paraCampo(config.laser_altura_max_cm)} />
          <ErroCampo campos={estado.campos} nome="laser_altura_max_cm" />
        </label>
      </div>
      {estado.erro && <div className="formerror" role="alert">{estado.erro}</div>}
      {estado.ok && <div className="alert alert-ok" role="status">Configurações salvas.</div>}
      <div className="formactions">
        <button type="submit" className="primary" disabled={enviando}>
          {enviando ? "Salvando..." : "Salvar configurações"}
        </button>
      </div>
    </form>
  );
}
