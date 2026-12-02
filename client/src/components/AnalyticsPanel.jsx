import { AlertTriangle, BarChart3, ChevronDown, ChevronUp } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useMemo, useState } from 'react';
import { moeda, numero } from '../utils/format.js';
import { ActivityHeatmap } from './arc/activity-heatmap/activity-heatmap.tsx';
import { LineChart } from './arc/line-chart/line-chart.tsx';

const DIAS_HEATMAP = 182;
const UNIDADE_HEATMAP = { one: 'movimentação', other: 'movimentações' };
const SERIES_FLUXO = [
  {
    key: 'entrada',
    label: 'Entradas',
    color: 'var(--chart-in-bg)',
    area: true
  },
  {
    key: 'saida',
    label: 'Saídas',
    color: 'var(--accent-warn)',
    dashed: true,
    area: false
  }
];

function chaveDiaLocal(date) {
  const ano = date.getFullYear();
  const mes = String(date.getMonth() + 1).padStart(2, '0');
  const dia = String(date.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function formatarDiaCurto(date) {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit'
  }).format(date);
}

function formatarDiaCompleto(date) {
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short'
  }).format(date);
}

function inicioPeriodo(dias) {
  const data = new Date();
  data.setHours(0, 0, 0, 0);
  data.setDate(data.getDate() - (dias - 1));
  return data;
}

function agruparValorPorRelacao(produtos, catalogo, extrairRelacao, fallbackNome) {
  const nomesPorId = new Map(catalogo.map((item) => [item._id, item.nome]));
  const grupos = new Map();
  let valorTotal = 0;

  for (const prod of produtos) {
    const { id, nome: nomeDireto, chaveFallback } = extrairRelacao(prod);
    const chave = id || chaveFallback;
    const nome = nomeDireto || nomesPorId.get(id) || fallbackNome;
    const valorItem = Math.max(0, Number(prod.quantidadeAtual || 0) * Number(prod.precoUnitario || 0));

    if (!grupos.has(chave)) {
      grupos.set(chave, {
        id,
        chave,
        nome,
        valor: 0,
        itens: 0,
        emAlerta: 0
      });
    }

    const atual = grupos.get(chave);
    atual.valor += valorItem;
    atual.itens += 1;
    if (prod.emAlerta) {
      atual.emAlerta += 1;
    }
    valorTotal += valorItem;
  }

  const lista = Array.from(grupos.values()).sort((a, b) => {
    if (b.valor !== a.valor) return b.valor - a.valor;
    if (b.itens !== a.itens) return b.itens - a.itens;
    return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
  });

  return {
    lista,
    valorTotal,
    maxValor: Math.max(1, ...lista.map((item) => item.valor))
  };
}

export function AnalyticsPanel({
  aberto,
  onToggle,
  periodoDias,
  onMudarPeriodo,
  produtos,
  categorias,
  fornecedores = [],
  movimentacoes,
  carregando,
  categoriaSelecionada,
  onAlternarCategoria,
  fornecedorSelecionado = '',
  onAlternarFornecedor,
  statusSelecionado = '',
  onAlternarStatus,
  tipoMovSelecionado = '',
  onAlternarTipoMov,
  buscaAtiva,
  onSelecionarProduto,
  buscaMovAtiva = '',
  onSelecionarUsuarioMov
}) {
  const [abaAnalitica, setAbaAnalitica] = useState('geral');
  const [indiceDiaAtivo, setIndiceDiaAtivo] = useState(null);
  const [dataHeatmapSelecionada, setDataHeatmapSelecionada] = useState(null);
  const reducedMotion = Boolean(useReducedMotion());

  const movimentacoesPeriodo = useMemo(() => {
    const inicio = inicioPeriodo(periodoDias);
    return movimentacoes.filter((item) => {
      const dataItem = new Date(item.createdAt);
      return !Number.isNaN(dataItem.getTime()) && dataItem >= inicio;
    });
  }, [movimentacoes, periodoDias]);

  const analiseFluxo = useMemo(() => {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    const dias = [];
    const mapa = new Map();

    for (let offset = periodoDias - 1; offset >= 0; offset -= 1) {
      const data = new Date(hoje);
      data.setDate(hoje.getDate() - offset);
      const chave = chaveDiaLocal(data);
      const bucket = {
        key: chave,
        label: formatarDiaCompleto(data),
        axisLabel: formatarDiaCurto(data),
        values: { entrada: 0, saida: 0 },
        registros: 0
      };
      dias.push(bucket);
      mapa.set(chave, bucket);
    }

    let totalEntradas = 0;
    let totalSaidas = 0;

    for (const item of movimentacoesPeriodo) {
      if (item.tipo !== 'entrada' && item.tipo !== 'saida') {
        continue;
      }
      const bucket = mapa.get(chaveDiaLocal(new Date(item.createdAt)));
      if (!bucket) {
        continue;
      }
      const qtd = Number(item.quantidade || 0);
      if (item.tipo === 'entrada') {
        bucket.values.entrada += qtd;
        totalEntradas += qtd;
      } else {
        bucket.values.saida += qtd;
        totalSaidas += qtd;
      }
      bucket.registros += 1;
    }

    return {
      dias,
      totalEntradas,
      totalSaidas
    };
  }, [movimentacoesPeriodo, periodoDias]);

  const dadosHeatmap = useMemo(() => {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    const dias = [];
    const detalhesPorDia = new Map();

    for (let offset = DIAS_HEATMAP - 1; offset >= 0; offset -= 1) {
      const data = new Date(hoje);
      data.setDate(hoje.getDate() - offset);
      const chave = chaveDiaLocal(data);
      const entrada = {
        date: chave,
        count: 0,
        rotulo: formatarDiaCompleto(data),
        entrada: 0,
        saida: 0,
        ajuste: 0,
        registros: 0
      };
      dias.push({ date: chave, count: 0 });
      detalhesPorDia.set(chave, entrada);
    }

    const indicesPorChave = new Map(dias.map((item, index) => [item.date, index]));

    for (const item of movimentacoes) {
      const dataItem = new Date(item.createdAt);
      if (Number.isNaN(dataItem.getTime())) {
        continue;
      }
      const chave = chaveDiaLocal(dataItem);
      const idx = indicesPorChave.get(chave);
      if (idx === undefined) {
        continue;
      }
      const qtd = Number(item.quantidade || 0);
      const detalhe = detalhesPorDia.get(chave);
      dias[idx].count += 1;
      detalhe.count += 1;
      detalhe.registros += 1;
      if (item.tipo === 'entrada') detalhe.entrada += qtd;
      else if (item.tipo === 'saida') detalhe.saida += qtd;
      else if (item.tipo === 'ajuste') detalhe.ajuste += qtd;
    }

    return {
      dias,
      detalhesPorDia,
      ultimoDiaComMovimento:
        Array.from(detalhesPorDia.values())
          .reverse()
          .find((item) => item.registros > 0)?.date || null
    };
  }, [movimentacoes]);

  const valorPorCategoria = useMemo(
    () =>
      agruparValorPorRelacao(
        produtos,
        categorias,
        (prod) => ({
          id: prod.categoria?._id || prod.categoria || '',
          nome: prod.categoria?.nome,
          chaveFallback: 'sem-categoria'
        }),
        'Sem categoria'
      ),
    [produtos, categorias]
  );

  const valorPorFornecedor = useMemo(() => {
    const resultado = agruparValorPorRelacao(
      produtos,
      fornecedores,
      (prod) => ({
        id: prod.fornecedor?._id || prod.fornecedor || '',
        nome: prod.fornecedor?.nome,
        chaveFallback: 'sem-fornecedor'
      }),
      'Sem fornecedor'
    );
    return {
      ...resultado,
      lista: resultado.lista.slice(0, 6)
    };
  }, [produtos, fornecedores]);

  const rankingSaidas = useMemo(() => {
    const produtosPorId = new Map(produtos.map((item) => [item._id, item]));
    const acumulado = new Map();

    for (const item of movimentacoesPeriodo) {
      if (item.tipo !== 'saida') {
        continue;
      }

      const prodId = item.produto?._id || item.produto || '';
      const prodAtual = prodId ? produtosPorId.get(prodId) : null;
      const nome = prodAtual?.nome || item.produto?.nome || 'Produto removido';
      const chave = prodId || nome;

      if (!acumulado.has(chave)) {
        acumulado.set(chave, {
          chave,
          id: prodId,
          nome,
          unidade: prodAtual?.unidadeMedida || item.produto?.unidadeMedida || 'un',
          quantidadeSaida: 0,
          movimentos: 0,
          emAlerta: Boolean(prodAtual?.emAlerta),
          ativo: Boolean(prodAtual)
        });
      }

      const atual = acumulado.get(chave);
      atual.quantidadeSaida += Number(item.quantidade || 0);
      atual.movimentos += 1;
    }

    const top = Array.from(acumulado.values())
      .sort((a, b) => b.quantidadeSaida - a.quantidadeSaida)
      .slice(0, 6);

    return {
      top,
      maxQuantidade: Math.max(1, ...top.map((item) => item.quantidadeSaida))
    };
  }, [movimentacoesPeriodo, produtos]);

  const saudeEstoque = useMemo(() => {
    let ok = 0;
    let alerta = 0;
    let zerado = 0;

    for (const item of produtos) {
      const qtd = Number(item.quantidadeAtual || 0);
      if (qtd <= 0) {
        zerado += 1;
      }
      if (item.emAlerta) {
        alerta += 1;
      } else {
        ok += 1;
      }
    }

    const total = produtos.length;
    const basePct = Math.max(total, 1);

    return {
      total,
      itens: [
        {
          id: 'ok',
          label: 'Estoque OK',
          meta: 'Acima do estoque mínimo',
          total: ok,
          percent: ok > 0 ? Math.max((ok / basePct) * 100, 4) : 0,
          pctTexto: total > 0 ? `${Math.round((ok / total) * 100)}%` : '0%',
          alert: false
        },
        {
          id: 'alerta',
          label: 'Em alerta',
          meta: 'Abaixo ou igual ao mínimo (inclui zerados)',
          total: alerta,
          percent: alerta > 0 ? Math.max((alerta / basePct) * 100, 4) : 0,
          pctTexto: total > 0 ? `${Math.round((alerta / total) * 100)}%` : '0%',
          alert: true
        },
        {
          id: 'zerado',
          label: 'Sem saldo (zerados)',
          meta: 'Quantidade atual igual a 0',
          total: zerado,
          percent: zerado > 0 ? Math.max((zerado / basePct) * 100, 4) : 0,
          pctTexto: total > 0 ? `${Math.round((zerado / total) * 100)}%` : '0%',
          alert: true
        }
      ]
    };
  }, [produtos]);

  const movimentacoesPorTipo = useMemo(() => {
    const mapa = {
      entrada: { id: 'entrada', label: 'Entradas', registros: 0, unidades: 0 },
      saida: { id: 'saida', label: 'Saídas', registros: 0, unidades: 0 },
      ajuste: { id: 'ajuste', label: 'Ajustes', registros: 0, unidades: 0 }
    };
    const motivosMapa = new Map();

    for (const item of movimentacoesPeriodo) {
      if (item.tipo in mapa) {
        mapa[item.tipo].registros += 1;
        mapa[item.tipo].unidades += Number(item.quantidade || 0);
      }

      const obs = String(item.observacao || '').trim();
      if (obs) {
        const chave = obs.toLowerCase();
        if (!motivosMapa.has(chave)) {
          motivosMapa.set(chave, { texto: obs, total: 0 });
        }
        motivosMapa.get(chave).total += 1;
      }
    }

    const lista = [mapa.entrada, mapa.saida, mapa.ajuste];
    const totalRegistros = movimentacoesPeriodo.length;
    const maxRegistros = Math.max(1, ...lista.map((t) => t.registros));
    const motivos = Array.from(motivosMapa.values())
      .sort((a, b) => b.total - a.total || a.texto.localeCompare(b.texto, 'pt-BR'))
      .slice(0, 3);

    return {
      lista,
      totalRegistros,
      maxRegistros,
      motivos
    };
  }, [movimentacoesPeriodo]);

  const atividadePorUsuario = useMemo(() => {
    const grupos = new Map();

    for (const item of movimentacoesPeriodo) {
      const nome = String(item.usuario || '').trim() || 'Sistema';
      const chave = nome.toLowerCase();
      if (!grupos.has(chave)) {
        grupos.set(chave, {
          chave,
          nome,
          registros: 0,
          entrada: 0,
          saida: 0,
          ajuste: 0
        });
      }

      const atual = grupos.get(chave);
      atual.registros += 1;
      if (item.tipo === 'entrada') atual.entrada += 1;
      else if (item.tipo === 'saida') atual.saida += 1;
      else if (item.tipo === 'ajuste') atual.ajuste += 1;
    }

    const lista = Array.from(grupos.values())
      .sort((a, b) => b.registros - a.registros || a.nome.localeCompare(b.nome, 'pt-BR'))
      .slice(0, 6);

    return {
      lista,
      totalRegistros: movimentacoesPeriodo.length,
      maxRegistros: Math.max(1, ...lista.map((u) => u.registros))
    };
  }, [movimentacoesPeriodo]);

  const diaInspecionado =
    indiceDiaAtivo !== null && analiseFluxo.dias[indiceDiaAtivo]
      ? analiseFluxo.dias[indiceDiaAtivo]
      : null;

  const chaveHeatmapExibida = dataHeatmapSelecionada || dadosHeatmap.ultimoDiaComMovimento;
  const detalheHeatmap = chaveHeatmapExibida
    ? dadosHeatmap.detalhesPorDia.get(chaveHeatmapExibida) || null
    : null;

  const temFluxo = analiseFluxo.totalEntradas > 0 || analiseFluxo.totalSaidas > 0;
  const buscaMovNormalizada = buscaMovAtiva.trim().toLowerCase();
  const usuarioFiltradoAtivo = atividadePorUsuario.lista.some(
    (u) => u.chave === buscaMovNormalizada
  );
  const motivoFiltradoAtivo = movimentacoesPorTipo.motivos.some(
    (m) => m.texto.toLowerCase() === buscaMovNormalizada
  );

  return (
    <section aria-label="Análises e indicadores do estoque" className="panel analytics-panel">
      <div className="analytics-header">
        <div className="analytics-heading">
          <button
            aria-controls="bloco-graficos-conteudo"
            aria-expanded={aberto}
            className="analytics-toggle"
            onClick={onToggle}
            type="button"
          >
            <BarChart3 aria-hidden="true" size={18} />
            <span className="analytics-toggle-title">Visão analítica</span>
            <span className="analytics-toggle-meta">
              {periodoDias} dias · {numero(analiseFluxo.totalEntradas)} ent. / {numero(analiseFluxo.totalSaidas)} saí.
            </span>
            {aberto ? (
              <ChevronUp aria-hidden="true" className="analytics-chevron" size={17} />
            ) : (
              <ChevronDown aria-hidden="true" className="analytics-chevron" size={17} />
            )}
          </button>
        </div>

        {aberto && (
          <div className="analytics-controls">
            <div aria-label="Abas de indicadores" className="analytics-tabs" role="tablist">
              <button
                aria-controls="painel-analitico-grid"
                aria-selected={abaAnalitica === 'geral'}
                className={`quick-chip ${abaAnalitica === 'geral' ? 'active' : ''}`}
                id="tab-analitica-geral"
                onClick={() => setAbaAnalitica('geral')}
                role="tab"
                type="button"
              >
                Fluxo e estoque
              </button>
              <button
                aria-controls="painel-analitico-grid"
                aria-selected={abaAnalitica === 'operacao'}
                className={`quick-chip ${abaAnalitica === 'operacao' ? 'active' : ''}`}
                id="tab-analitica-operacao"
                onClick={() => setAbaAnalitica('operacao')}
                role="tab"
                type="button"
              >
                Operação e fornecedores
              </button>
            </div>

            <div aria-label="Período dos gráficos" className="analytics-period-group" role="group">
              {[7, 30].map((dias) => (
                <button
                  aria-pressed={periodoDias === dias}
                  className={`quick-chip ${periodoDias === dias ? 'active' : ''}`}
                  key={dias}
                  onClick={() => onMudarPeriodo(dias)}
                  type="button"
                >
                  {dias} dias
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <AnimatePresence initial={false}>
        {aberto && (
          <motion.div
            animate={{ height: 'auto', opacity: 1 }}
            className="analytics-collapse"
            exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
            id="bloco-graficos-conteudo"
            initial={reducedMotion ? false : { height: 0, opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <div
              aria-labelledby={
                abaAnalitica === 'geral' ? 'tab-analitica-geral' : 'tab-analitica-operacao'
              }
              className="analytics-grid"
              id="painel-analitico-grid"
              role="tabpanel"
            >
              {abaAnalitica === 'geral' ? (
                <>
                  <article className="chart-card">
                    <div className="chart-card-header">
                      <div>
                        <h3>Entradas e saídas por dia</h3>
                        <p>Evolução diária nos últimos {periodoDias} dias</p>
                      </div>
                      <div className="chart-totals-inline">
                        <span>+{numero(analiseFluxo.totalEntradas)}</span>
                        <span>-{numero(analiseFluxo.totalSaidas)}</span>
                      </div>
                    </div>

                    {!temFluxo && !carregando ? (
                      <div className="chart-empty">
                        <strong>Sem movimentações no período</strong>
                        <span>Registre entradas ou saídas para visualizar a curva diária.</span>
                      </div>
                    ) : (
                      <>
                        <LineChart
                          categoryLabel="Data"
                          curve="linear"
                          data={temFluxo ? analiseFluxo.dias : []}
                          emptyLabel="Sem dados neste período"
                          formatTick={(valor) => numero(valor)}
                          formatValue={(valor) => `${numero(valor)} un`}
                          height={200}
                          label="Entradas e saídas por dia"
                          loading={carregando}
                          onActiveChange={(index) => setIndiceDiaAtivo(index)}
                          series={SERIES_FLUXO}
                        />
                        <div aria-live="polite" className="chart-day-inspector">
                          <div className="chart-day-readout">
                            {diaInspecionado ? (
                              <>
                                <strong>{diaInspecionado.label}</strong>
                                <span>
                                  +{numero(diaInspecionado.values.entrada)} ent. · -{numero(diaInspecionado.values.saida)} saí.
                                </span>
                              </>
                            ) : (
                              <span>Passe o cursor, toque ou use as setas no gráfico para inspecionar um dia.</span>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </article>

                  <article className="chart-card">
                    <div className="chart-card-header">
                      <div>
                        <h3>Frequência de movimentações</h3>
                        <p>Ritmo operacional nas últimas 26 semanas</p>
                      </div>
                      {dataHeatmapSelecionada && (
                        <button
                          className="chart-reset-btn"
                          onClick={() => setDataHeatmapSelecionada(null)}
                          type="button"
                        >
                          Limpar
                        </button>
                      )}
                    </div>

                    {carregando && movimentacoes.length === 0 ? (
                      <div className="loading-state" role="status" aria-live="polite">
                        Carregando histórico de atividade...
                      </div>
                    ) : (
                      <>
                        <ActivityHeatmap
                          className="heatmap-card-body"
                          days={dadosHeatmap.dias}
                          label="Frequência de movimentações nas últimas 26 semanas"
                          locale="pt-BR"
                          onSelectDate={(data) =>
                            setDataHeatmapSelecionada((atual) => (atual === data ? null : data))
                          }
                          period="26 semanas"
                          selectedDate={dataHeatmapSelecionada}
                          unit={UNIDADE_HEATMAP}
                        />

                        <div aria-live="polite" className="chart-day-inspector">
                          <div className="chart-day-readout">
                            {detalheHeatmap ? (
                              <>
                                <strong>
                                  {dataHeatmapSelecionada ? detalheHeatmap.rotulo : `Último dia ativo (${detalheHeatmap.rotulo})`}
                                </strong>
                                <span>
                                  {numero(detalheHeatmap.registros)} reg. · +{numero(detalheHeatmap.entrada)} ent. · -
                                  {numero(detalheHeatmap.saida)} saí. · {numero(detalheHeatmap.ajuste)} aj.
                                </span>
                              </>
                            ) : (
                              <span>Nenhuma movimentação registrada nas últimas 26 semanas.</span>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </article>

                  <article className="chart-card">
                    <div className="chart-card-header">
                      <div>
                        <h3>Onde está o valor do estoque</h3>
                        <p>Clique em uma categoria para filtrar a tabela de produtos</p>
                      </div>
                      {categoriaSelecionada && (
                        <button
                          className="chart-reset-btn"
                          onClick={() => onAlternarCategoria(categoriaSelecionada)}
                          type="button"
                        >
                          Limpar
                        </button>
                      )}
                    </div>

                    {carregando && produtos.length === 0 ? (
                      <div className="loading-state" role="status" aria-live="polite">
                        Carregando categorias...
                      </div>
                    ) : valorPorCategoria.lista.length === 0 ? (
                      <div className="chart-empty">
                        <strong>Nenhum produto ativo</strong>
                        <span>Cadastre produtos para acompanhar o valor distribuído por categoria.</span>
                      </div>
                    ) : valorPorCategoria.valorTotal <= 0 ? (
                      <div className="chart-empty">
                        <strong>Sem valores unitários cadastrados</strong>
                        <span>Informe o preço unitário dos produtos para calcular o valor por categoria.</span>
                      </div>
                    ) : (
                      <div className="hbar-list">
                        {valorPorCategoria.lista.map((cat) => {
                          const pctTotal =
                            valorPorCategoria.valorTotal > 0
                              ? Math.round((cat.valor / valorPorCategoria.valorTotal) * 100)
                              : 0;
                          const larguraBarra = Math.max((cat.valor / valorPorCategoria.maxValor) * 100, 3);
                          const selecionada = Boolean(cat.id && categoriaSelecionada === cat.id);
                          const subtexto = `${cat.itens} ${cat.itens === 1 ? 'item' : 'itens'}${
                            cat.emAlerta > 0 ? ` · ${cat.emAlerta} em alerta` : ''
                          }`;

                          return (
                            <HorizontalBarItem
                              active={selecionada}
                              key={cat.chave}
                              label={cat.nome}
                              meta={subtexto}
                              onClick={cat.id ? () => onAlternarCategoria(cat.id) : undefined}
                              percent={larguraBarra}
                              subValue={`${pctTotal}%`}
                              value={moeda(cat.valor)}
                            />
                          );
                        })}
                      </div>
                    )}
                  </article>

                  <article className="chart-card">
                    <div className="chart-card-header">
                      <div>
                        <h3>Produtos com maior saída</h3>
                        <p>Itens mais movimentados nos últimos {periodoDias} dias</p>
                      </div>
                      {buscaAtiva && (
                        <button
                          className="chart-reset-btn"
                          onClick={() => onSelecionarProduto('')}
                          type="button"
                        >
                          Limpar
                        </button>
                      )}
                    </div>

                    {carregando && movimentacoes.length === 0 ? (
                      <div className="loading-state" role="status" aria-live="polite">
                        Calculando saídas do período...
                      </div>
                    ) : rankingSaidas.top.length === 0 ? (
                      <div className="chart-empty">
                        <strong>Nenhuma saída no período</strong>
                        <span>As saídas registradas nos últimos {periodoDias} dias aparecerão aqui.</span>
                      </div>
                    ) : (
                      <div className="hbar-list">
                        {rankingSaidas.top.map((item) => {
                          const larguraBarra = Math.max(
                            (item.quantidadeSaida / rankingSaidas.maxQuantidade) * 100,
                            5
                          );
                          const selecionado =
                            item.ativo && buscaAtiva.trim().toLowerCase() === item.nome.toLowerCase();

                          return (
                            <HorizontalBarItem
                              active={selecionado}
                              alert={item.ativo && item.emAlerta}
                              key={item.chave}
                              label={item.nome}
                              meta={`${item.movimentos} ${item.movimentos === 1 ? 'saída' : 'saídas'}`}
                              onClick={
                                item.ativo
                                  ? () => onSelecionarProduto(selecionado ? '' : item.nome)
                                  : undefined
                              }
                              percent={larguraBarra}
                              value={`${numero(item.quantidadeSaida)} ${item.unidade}`}
                            />
                          );
                        })}
                      </div>
                    )}
                  </article>
                </>
              ) : (
                <>
                  <article className="chart-card">
                    <div className="chart-card-header">
                      <div>
                        <h3>Saúde do estoque</h3>
                        <p>Clique em um status para filtrar a tabela de produtos</p>
                      </div>
                      {statusSelecionado && onAlternarStatus && (
                        <button
                          className="chart-reset-btn"
                          onClick={() => onAlternarStatus(statusSelecionado)}
                          type="button"
                        >
                          Limpar
                        </button>
                      )}
                    </div>

                    {carregando && produtos.length === 0 ? (
                      <div className="loading-state" role="status" aria-live="polite">
                        Analisando níveis de estoque...
                      </div>
                    ) : saudeEstoque.total === 0 ? (
                      <div className="chart-empty">
                        <strong>Nenhum produto ativo</strong>
                        <span>Cadastre produtos para acompanhar a distribuição de saúde do estoque.</span>
                      </div>
                    ) : (
                      <div className="hbar-list">
                        {saudeEstoque.itens.map((faixa) => (
                          <HorizontalBarItem
                            active={statusSelecionado === faixa.id}
                            alert={faixa.alert}
                            key={faixa.id}
                            label={faixa.label}
                            meta={faixa.meta}
                            onClick={onAlternarStatus ? () => onAlternarStatus(faixa.id) : undefined}
                            percent={faixa.percent}
                            subValue={faixa.pctTexto}
                            value={`${numero(faixa.total)} ${faixa.total === 1 ? 'item' : 'itens'}`}
                          />
                        ))}
                      </div>
                    )}
                  </article>

                  <article className="chart-card">
                    <div className="chart-card-header">
                      <div>
                        <h3>Valor por fornecedor</h3>
                        <p>Clique em um fornecedor para filtrar os produtos</p>
                      </div>
                      {fornecedorSelecionado && onAlternarFornecedor && (
                        <button
                          className="chart-reset-btn"
                          onClick={() => onAlternarFornecedor(fornecedorSelecionado)}
                          type="button"
                        >
                          Limpar
                        </button>
                      )}
                    </div>

                    {carregando && produtos.length === 0 ? (
                      <div className="loading-state" role="status" aria-live="polite">
                        Carregando fornecedores...
                      </div>
                    ) : valorPorFornecedor.lista.length === 0 ? (
                      <div className="chart-empty">
                        <strong>Nenhum fornecedor vinculado</strong>
                        <span>Cadastre produtos com fornecedor para visualizar esta distribuição.</span>
                      </div>
                    ) : (
                      <div className="hbar-list">
                        {valorPorFornecedor.lista.map((forn) => {
                          const pctTotal =
                            valorPorFornecedor.valorTotal > 0
                              ? Math.round((forn.valor / valorPorFornecedor.valorTotal) * 100)
                              : 0;
                          const larguraBarra =
                            valorPorFornecedor.valorTotal > 0
                              ? Math.max((forn.valor / valorPorFornecedor.maxValor) * 100, 3)
                              : Math.max((forn.itens / Math.max(1, ...valorPorFornecedor.lista.map((f) => f.itens))) * 100, 6);
                          const selecionado = Boolean(forn.id && fornecedorSelecionado === forn.id);
                          const subtexto = `${forn.itens} ${forn.itens === 1 ? 'item' : 'itens'}${
                            forn.emAlerta > 0 ? ` · ${forn.emAlerta} em alerta` : ''
                          }`;

                          return (
                            <HorizontalBarItem
                              active={selecionado}
                              key={forn.chave}
                              label={forn.nome}
                              meta={subtexto}
                              onClick={forn.id && onAlternarFornecedor ? () => onAlternarFornecedor(forn.id) : undefined}
                              percent={larguraBarra}
                              subValue={valorPorFornecedor.valorTotal > 0 ? `${pctTotal}%` : undefined}
                              value={moeda(forn.valor)}
                            />
                          );
                        })}
                      </div>
                    )}
                  </article>

                  <article className="chart-card">
                    <div className="chart-card-header">
                      <div>
                        <h3>Movimentações por tipo e motivo</h3>
                        <p>Clique para filtrar as últimas movimentações ({periodoDias} dias)</p>
                      </div>
                      {(tipoMovSelecionado || motivoFiltradoAtivo) && (
                        <button
                          className="chart-reset-btn"
                          onClick={() => {
                            if (tipoMovSelecionado && onAlternarTipoMov) {
                              onAlternarTipoMov(tipoMovSelecionado);
                            }
                            if (motivoFiltradoAtivo && onSelecionarUsuarioMov) {
                              onSelecionarUsuarioMov('');
                            }
                          }}
                          type="button"
                        >
                          Limpar
                        </button>
                      )}
                    </div>

                    {carregando && movimentacoes.length === 0 ? (
                      <div className="loading-state" role="status" aria-live="polite">
                        Agrupando movimentações...
                      </div>
                    ) : movimentacoesPorTipo.totalRegistros === 0 ? (
                      <div className="chart-empty">
                        <strong>Sem movimentações no período</strong>
                        <span>As entradas, saídas e ajustes dos últimos {periodoDias} dias aparecerão aqui.</span>
                      </div>
                    ) : (
                      <>
                        <div className="hbar-list">
                          {movimentacoesPorTipo.lista.map((tipo) => {
                            const pctTotal = Math.round(
                              (tipo.registros / Math.max(movimentacoesPorTipo.totalRegistros, 1)) * 100
                            );
                            const larguraBarra =
                              tipo.registros > 0
                                ? Math.max((tipo.registros / movimentacoesPorTipo.maxRegistros) * 100, 4)
                                : 0;

                            return (
                              <HorizontalBarItem
                                active={tipoMovSelecionado === tipo.id}
                                key={tipo.id}
                                label={tipo.label}
                                meta={`${numero(tipo.unidades)} un movimentadas`}
                                onClick={onAlternarTipoMov ? () => onAlternarTipoMov(tipo.id) : undefined}
                                percent={larguraBarra}
                                subValue={`${pctTotal}%`}
                                value={`${numero(tipo.registros)} reg.`}
                              />
                            );
                          })}
                        </div>

                        {movimentacoesPorTipo.motivos.length > 0 && (
                          <div className="chart-reasons-footer">
                            <span className="chart-reasons-label">Motivos frequentes:</span>
                            <div className="chart-reasons-chips">
                              {movimentacoesPorTipo.motivos.map((motivo) => {
                                const ativo = buscaMovNormalizada === motivo.texto.toLowerCase();
                                return (
                                  <button
                                    aria-pressed={ativo}
                                    className={`quick-chip ${ativo ? 'active' : ''}`}
                                    key={motivo.texto}
                                    onClick={
                                      onSelecionarUsuarioMov
                                        ? () => onSelecionarUsuarioMov(motivo.texto)
                                        : undefined
                                    }
                                    type="button"
                                  >
                                    <span>{motivo.texto}</span>
                                    <span className="chip-count">{numero(motivo.total)}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </article>

                  <article className="chart-card">
                    <div className="chart-card-header">
                      <div>
                        <h3>Atividade por usuário</h3>
                        <p>Clique em um responsável para filtrar o histórico ({periodoDias} dias)</p>
                      </div>
                      {usuarioFiltradoAtivo && onSelecionarUsuarioMov && (
                        <button
                          className="chart-reset-btn"
                          onClick={() => onSelecionarUsuarioMov('')}
                          type="button"
                        >
                          Limpar
                        </button>
                      )}
                    </div>

                    {carregando && movimentacoes.length === 0 ? (
                      <div className="loading-state" role="status" aria-live="polite">
                        Apurando registros por usuário...
                      </div>
                    ) : atividadePorUsuario.lista.length === 0 ? (
                      <div className="chart-empty">
                        <strong>Sem atividade no período</strong>
                        <span>Os lançamentos da equipe nos últimos {periodoDias} dias aparecerão aqui.</span>
                      </div>
                    ) : (
                      <div className="hbar-list">
                        {atividadePorUsuario.lista.map((usuario) => {
                          const pctTotal = Math.round(
                            (usuario.registros / Math.max(atividadePorUsuario.totalRegistros, 1)) * 100
                          );
                          const larguraBarra = Math.max(
                            (usuario.registros / atividadePorUsuario.maxRegistros) * 100,
                            5
                          );
                          const ativo = buscaMovNormalizada === usuario.chave;

                          return (
                            <HorizontalBarItem
                              active={ativo}
                              key={usuario.chave}
                              label={usuario.nome}
                              meta={`${numero(usuario.entrada)} ent. · ${numero(usuario.saida)} saí. · ${numero(usuario.ajuste)} aj.`}
                              onClick={
                                onSelecionarUsuarioMov
                                  ? () => onSelecionarUsuarioMov(usuario.nome)
                                  : undefined
                              }
                              percent={larguraBarra}
                              subValue={`${pctTotal}%`}
                              value={`${numero(usuario.registros)} ${usuario.registros === 1 ? 'mov.' : 'movs.'}`}
                            />
                          );
                        })}
                      </div>
                    )}
                  </article>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function HorizontalBarItem({ label, meta, value, subValue, percent, active = false, alert = false, onClick }) {
  const content = (
    <>
      <div className="hbar-top">
        <span className="hbar-name">
          <strong>
            {label}
            {alert && (
              <span className="hbar-alert-tag">
                <AlertTriangle aria-hidden="true" size={12} />
                Alerta
              </span>
            )}
          </strong>
          <small>{meta}</small>
        </span>
        <span className="hbar-value">
          <strong>{value}</strong>
          {subValue && <small>{subValue}</small>}
        </span>
      </div>
      <div aria-hidden="true" className="hbar-track">
        <span
          className={`hbar-fill ${alert ? 'is-alert' : ''}`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </>
  );

  if (!onClick) {
    return <div className="hbar-row is-static">{content}</div>;
  }

  return (
    <button
      aria-pressed={active}
      className={`hbar-row ${active ? 'active' : ''}`}
      onClick={onClick}
      type="button"
    >
      {content}
    </button>
  );
}
