import "server-only";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { LOGO_PDF } from "./logo-pdf";
import { reais } from "./numeros";
import { type Condicao, centavos, dataBR, diasEntre, linhasPagamento, textoBase, textoMedidas } from "./textos";

// PDF comercial do orçamento (modelo aprovado: referencias/pdf/innovax-11-modelo-orcamento.pdf).
// Recebe somente dados comerciais: nada de custo, margem, fornecedor ou observação interna.

export type OrcamentoPdf = {
  numero: string;
  emissao: string;
  validade_ate: string;
  cliente_nome: string;
  cliente_endereco: string | null;
  prazo_texto: string;
  condicao: Condicao;
  condicao_texto: string | null;
  observacoes: string | null;
  subtotal: number;
  desconto: number;
  total: number;
  rodape: string;
  itens: {
    descricao: string;
    unidade: string;
    largura_m: number | null;
    altura_m: number | null;
    quantidade: number;
    base: number;
    preco_unitario: number;
    total_produto: number;
    adicionais: { descricao: string; unidade: string; base: number; preco_unitario: number; total: number; incluso: boolean }[];
  }[];
};

// Sem hifenização automática (as regras padrão são do inglês e quebram palavras em português).
Font.registerHyphenationCallback((palavra) => [palavra]);

const PRETO = "#211923";
const MAGENTA = "#d6246e";
const CINZA = "#f3f1f4";
const TEXTO = "#29212e";
const SUAVE = "#6f6672";

const s = StyleSheet.create({
  page: { paddingTop: 32, paddingBottom: 60, fontFamily: "Helvetica", fontSize: 10, color: TEXTO },
  header: { marginTop: -32, backgroundColor: PRETO, paddingHorizontal: 42, paddingTop: 30, paddingBottom: 26, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  logo: { width: 175, height: 97 },
  headerRight: { alignItems: "flex-end" },
  titulo: { color: "#ffffff", fontSize: 25, fontFamily: "Helvetica-Bold" },
  numero: { color: "#ffffff", fontSize: 12, marginTop: 10 },
  emissao: { color: "#f3a6c8", fontSize: 10, marginTop: 10 },
  faixa: { height: 5, backgroundColor: MAGENTA },
  corpo: { paddingHorizontal: 42, paddingTop: 26 },
  caixa: { backgroundColor: CINZA, padding: 14, flexDirection: "row" },
  caixaCol: { flex: 1, paddingRight: 10 },
  rotulo: { color: MAGENTA, fontSize: 8, fontFamily: "Helvetica-Bold", letterSpacing: 0.5, marginBottom: 9 },
  forte: { fontFamily: "Helvetica-Bold", fontSize: 11 },
  linha: { fontSize: 10.5, marginTop: 3 },
  secao: { fontSize: 15, fontFamily: "Helvetica-Bold", marginTop: 24 },
  subtitulo: { color: SUAVE, marginTop: 5, marginBottom: 12 },
  thead: { backgroundColor: PRETO, flexDirection: "row", paddingVertical: 10, paddingHorizontal: 10 },
  th: { color: "#ffffff", fontSize: 8, fontFamily: "Helvetica-Bold" },
  tr: { flexDirection: "row", paddingVertical: 9, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: "#e8e3ea" },
  trPar: { backgroundColor: "#f7f5f8" },
  cDesc: { flex: 4.2, paddingRight: 8 },
  cQtd: { flex: 0.8 },
  cBase: { flex: 1.3 },
  cUnit: { flex: 1.5, textAlign: "right" },
  cTotal: { flex: 1.7, textAlign: "right" },
  descNome: { fontFamily: "Helvetica-Bold", fontSize: 10.5 },
  descDet: { color: SUAVE, fontSize: 8.5, marginTop: 3 },
  resumo: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 10, paddingVertical: 5 },
  total: { backgroundColor: MAGENTA, flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 14, paddingVertical: 14, marginTop: 10 },
  totalRotulo: { color: "#ffffff", fontFamily: "Helvetica-Bold", fontSize: 10 },
  totalValor: { color: "#ffffff", fontFamily: "Helvetica-Bold", fontSize: 20 },
  condicoes: { backgroundColor: CINZA, padding: 12, flexDirection: "row", marginTop: 10 },
  obs: { color: SUAVE, fontSize: 9.5, marginTop: 6, lineHeight: 1.4 },
  obrigado: { color: MAGENTA, fontFamily: "Helvetica-Bold", fontSize: 12, marginTop: 20 },
  rodape: { position: "absolute", bottom: 24, left: 42, right: 42, borderTopWidth: 1, borderTopColor: "#e2dde4", paddingTop: 8, flexDirection: "row", justifyContent: "space-between", color: SUAVE, fontSize: 8 },
});

function Cabecalho() {
  return (
    <View style={s.thead} fixed>
      <Text style={[s.th, s.cDesc]}>DESCRIÇÃO / MEDIDAS</Text>
      <Text style={[s.th, s.cQtd]}>QTD.</Text>
      <Text style={[s.th, s.cBase]}>BASE</Text>
      <Text style={[s.th, s.cUnit]}>UNITÁRIO</Text>
      <Text style={[s.th, s.cTotal]}>TOTAL</Text>
    </View>
  );
}

export function DocumentoOrcamento({ o }: { o: OrcamentoPdf }) {
  const total = centavos(o.total);
  const desconto = centavos(o.desconto);
  const dias = diasEntre(o.emissao, o.validade_ate);
  const linhas: { nome: string; detalhe: string; qtd: number; base: string; unit: string; total: string }[] = [];
  for (const i of o.itens) {
    const medidas = textoMedidas(i.unidade, i.largura_m, i.altura_m, i.quantidade);
    const inclusos = i.adicionais.filter((a) => a.incluso).map((a) => `${a.descricao} inclusa`);
    linhas.push({
      nome: i.descricao,
      detalhe: [medidas, ...inclusos].filter(Boolean).join(" · "),
      qtd: i.quantidade,
      base: textoBase(i.base, i.unidade),
      unit: reais(centavos(i.preco_unitario)),
      total: reais(centavos(i.total_produto)),
    });
    for (const a of i.adicionais.filter((x) => !x.incluso)) {
      linhas.push({
        nome: a.descricao,
        detalhe: `Serviço adicional · ${i.descricao}`,
        qtd: a.unidade === "m2" ? i.quantidade : 1,
        base: textoBase(a.base, a.unidade),
        unit: reais(centavos(a.preco_unitario)),
        total: reais(centavos(a.total)),
      });
    }
  }

  return (
    <Document title={`Orçamento ${o.numero} — INNOVAX`} author="INNOVAX" subject="Proposta comercial" creator="INNOVAX" producer="INNOVAX">
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- Image do react-pdf não tem alt */}
          <Image src={LOGO_PDF} style={s.logo} />
          <View style={s.headerRight}>
            <Text style={s.titulo}>ORÇAMENTO</Text>
            <Text style={s.numero}>Nº {o.numero}</Text>
            <Text style={s.emissao}>EMISSÃO  {dataBR(o.emissao)}</Text>
          </View>
        </View>
        <View style={s.faixa} />

        <View style={s.corpo}>
          <View style={s.caixa}>
            <View style={[s.caixaCol, { flex: 1.6 }]}>
              <Text style={s.rotulo}>PREPARADO PARA</Text>
              <Text style={s.forte}>{o.cliente_nome}</Text>
              {o.cliente_endereco && <Text style={s.linha}>{o.cliente_endereco}</Text>}
            </View>
            <View style={s.caixaCol}>
              <Text style={s.rotulo}>VALIDADE DA PROPOSTA</Text>
              <Text style={s.forte}>{dataBR(o.validade_ate)}</Text>
              <Text style={s.linha}>{dias} {dias === 1 ? "dia corrido" : "dias corridos"}</Text>
            </View>
          </View>

          <Text style={s.secao}>Produtos e serviços</Text>
          <Text style={s.subtitulo}>Proposta comercial de comunicação visual.</Text>

          <View>
            <Cabecalho />
            {linhas.map((l, n) => (
              <View key={n} style={n % 2 ? [s.tr, s.trPar] : s.tr} wrap={false}>
                <View style={s.cDesc}>
                  <Text style={s.descNome}>{l.nome}</Text>
                  {l.detalhe ? <Text style={s.descDet}>{l.detalhe}</Text> : null}
                </View>
                <Text style={s.cQtd}>{l.qtd}</Text>
                <Text style={s.cBase}>{l.base}</Text>
                <Text style={s.cUnit}>{l.unit}</Text>
                <Text style={[s.cTotal, { fontFamily: "Helvetica-Bold" }]}>{l.total}</Text>
              </View>
            ))}
          </View>

          <View wrap={false}>
            {desconto > 0n && (
              <>
                <View style={s.resumo}>
                  <Text>Subtotal</Text>
                  <Text>{reais(centavos(o.subtotal))}</Text>
                </View>
                <View style={s.resumo}>
                  <Text>Desconto</Text>
                  <Text>- {reais(desconto)}</Text>
                </View>
              </>
            )}
            <View style={s.total}>
              <Text style={s.totalRotulo}>VALOR TOTAL DA PROPOSTA</Text>
              <Text style={s.totalValor}>{reais(total)}</Text>
            </View>
          </View>

          <View wrap={false}>
            <Text style={s.secao}>Condições comerciais</Text>
            <View style={s.condicoes}>
              <View style={s.caixaCol}>
                <Text style={s.forte}>Pagamento</Text>
                {linhasPagamento(o.condicao, o.condicao_texto, total).map((l) => (
                  <Text key={l} style={s.linha}>
                    {l}
                  </Text>
                ))}
              </View>
              <View style={s.caixaCol}>
                <Text style={s.forte}>Prazo de entrega</Text>
                <Text style={s.linha}>{o.prazo_texto}</Text>
              </View>
            </View>
          </View>

          {o.observacoes && (
            <View style={{ marginTop: 16 }}>
              <Text style={s.forte} minPresenceAhead={30}>
                Observações
              </Text>
              <Text style={s.obs}>{o.observacoes}</Text>
            </View>
          )}
          <Text style={s.obrigado}>Obrigado pela preferência!</Text>
        </View>

        <View style={s.rodape} fixed>
          <Text>{o.rodape}</Text>
          <Text render={({ pageNumber, totalPages }) => `ORÇAMENTO ${o.numero} • ${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export function gerarPdfOrcamento(o: OrcamentoPdf): Promise<Buffer> {
  return renderToBuffer(<DocumentoOrcamento o={o} />);
}
