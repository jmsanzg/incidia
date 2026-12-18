<script setup>
import { computed, ref, watch } from 'vue';
import { state, currentUser, canReports, queries, toast } from '../stores/app.js';
import { STATUS } from '../domain/constants.js';
import {
  dateInputToIso,
  errorMessage,
  formatDate,
  formatDateTime,
  formatDuration,
  toDateInput,
} from '../utils/format.js';
import PageHeader from '../components/PageHeader.vue';
import AccessDenied from '../components/AccessDenied.vue';
import EmptyState from '../components/EmptyState.vue';

const DAY = 86400000;
const BAR_COLORS = ['#1ab394', '#3b82f6', '#8b5cf6', '#f2a13c', '#ec4899', '#0ea5e9', '#14b8a6', '#f97316'];
const STATUS_COLORS = {
  [STATUS.CREATED]: '#3b82f6',
  [STATUS.IN_PROGRESS]: '#f2a13c',
  [STATUS.PENDING_CLOSE]: '#8b5cf6',
  [STATUS.CLOSED]: '#16a37f',
};

const today = new Date();
const from = ref(toDateInput(new Date(today.getTime() - 90 * DAY)));
const to = ref(toDateInput(today));
const report = ref(null);
const error = ref('');

const user = computed(() => currentUser.value);

function rangeForDays(days) {
  const end = new Date();
  const start = new Date(end.getTime() - (days - 1) * DAY);
  return { from: toDateInput(start), to: toDateInput(end) };
}

const presets = computed(() => {
  const earliest = state.incidents.reduce(
    (min, incident) => (!min || incident.created_at < min ? incident.created_at : min),
    null,
  );
  return [
    { key: '7d', label: '7 días', ...rangeForDays(7) },
    { key: '30d', label: '30 días', ...rangeForDays(30) },
    { key: '90d', label: '90 días', ...rangeForDays(90) },
    {
      key: 'year',
      label: 'Este año',
      from: `${new Date().getFullYear()}-01-01`,
      to: toDateInput(new Date()),
    },
    {
      key: 'all',
      label: 'Todo',
      from: earliest ? toDateInput(new Date(earliest)) : toDateInput(new Date()),
      to: toDateInput(new Date()),
    },
  ];
});

function applyPreset(preset) {
  from.value = preset.from;
  to.value = preset.to;
}

function isActivePreset(preset) {
  return preset.from === from.value && preset.to === to.value;
}

function buildReport() {
  error.value = '';
  if (!from.value || !to.value) {
    report.value = null;
    error.value = 'Indica una fecha de inicio y una fecha de fin para calcular la extracción.';
    return;
  }
  const fromIso = dateInputToIso(from.value, false);
  const toIso = dateInputToIso(to.value, true);
  if (fromIso > toIso) {
    report.value = null;
    error.value = 'La fecha de inicio no puede ser posterior a la fecha de fin.';
    return;
  }
  try {
    report.value = queries.report(fromIso, toIso);
  } catch (caught) {
    report.value = null;
    error.value = errorMessage(caught);
  }
}

watch(
  [from, to, () => state.currentUserId, () => state.dataEpoch],
  () => {
    if (canReports.value) buildReport();
  },
  { immediate: true },
);

const rangeLabel = computed(() => {
  if (!report.value) return '';
  return `${formatDate(report.value.from)} — ${formatDate(report.value.to)}`;
});

function pct(part, total) {
  if (!total) return 0;
  const value = (part / total) * 100;
  return value > 0 && value < 1 ? '< 1' : Math.round(value);
}

function barWidth(part, max) {
  if (!max) return '0%';
  return `${Math.max(part > 0 ? 3 : 0, Math.round((part / max) * 100))}%`;
}

const maxTypology = computed(() =>
  Math.max(0, ...(report.value?.byTypology || []).map((row) => row.total)),
);

const maxResolution = computed(() =>
  Math.max(0, ...(report.value?.byResolution || []).map((row) => row.total)),
);

const donutStyle = computed(() => {
  const rows = report.value?.byStatus || [];
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  if (!total) return { background: '#eef1f7' };
  let cursor = 0;
  const stops = [];
  for (const row of rows) {
    if (!row.total) continue;
    const start = (cursor / total) * 100;
    cursor += row.total;
    const end = (cursor / total) * 100;
    stops.push(`${STATUS_COLORS[row.status]} ${start}% ${end}%`);
  }
  return { background: `conic-gradient(${stops.join(', ')})` };
});

const summaryMetrics = computed(() => {
  const time = report.value?.resolutionTime;
  if (!time || time.closedCount === 0) {
    return [
      { label: 'Tiempo medio', value: '—', icon: 'ti-clock' },
      { label: 'Tiempo mediano', value: '—', icon: 'ti-hourglass' },
      { label: 'Mínimo', value: '—', icon: 'ti-arrow-down' },
      { label: 'Máximo', value: '—', icon: 'ti-arrow-up' },
    ];
  }
  return [
    { label: 'Tiempo medio', value: formatDuration(time.averageHours), icon: 'ti-clock' },
    { label: 'Tiempo mediano', value: formatDuration(time.medianHours), icon: 'ti-hourglass' },
    { label: 'Mínimo', value: formatDuration(time.minHours), icon: 'ti-arrow-down' },
    { label: 'Máximo', value: formatDuration(time.maxHours), icon: 'ti-arrow-up' },
  ];
});

function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function exportCsv() {
  if (!report.value) return;
  const ids = new Set(report.value.exportedIds);
  const rows = state.incidents
    .filter((incident) => ids.has(incident.id))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const headers = [
    'Código',
    'Título',
    'Tipología',
    'Departamento',
    'Originante',
    'Asignado',
    'Estado',
    'Fecha creación',
    'Fecha aceptación',
    'Fecha propuesta de cierre',
    'Fecha cierre',
    'Resolución',
    'Explicación de la resolución',
    'Tiempo de resolución (horas)',
  ];
  const lines = [headers.map(csvCell).join(';')];
  for (const incident of rows) {
    const hours =
      incident.status === STATUS.CLOSED && incident.closed_at
        ? ((new Date(incident.closed_at).getTime() - new Date(incident.created_at).getTime()) / 3600000).toFixed(2)
        : '';
    lines.push(
      [
        incident.code,
        incident.title,
        incident.typology_name,
        incident.department_name,
        incident.originator_name,
        incident.assignee_name || '',
        incident.status,
        incident.created_at,
        incident.accepted_at || '',
        incident.pending_close_at || '',
        incident.closed_at || '',
        incident.resolution_label || '',
        incident.resolution_text || '',
        hours,
      ]
        .map(csvCell)
        .join(';'),
    );
  }
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `incidencias_${from.value}_${to.value}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  toast(`CSV exportado con ${rows.length} ${rows.length === 1 ? 'incidencia' : 'incidencias'}.`, 'success');
}
</script>

<template>
  <div class="page">
    <AccessDenied
      v-if="!canReports"
      title="Extracción de datos restringida"
      :text="`La extracción de datos solo está disponible para administradores y responsables de departamento. Estás viendo la herramienta como ${user?.name || 'un usuario sin permisos'}.`"
    />

    <template v-else>
      <PageHeader
        eyebrow="Análisis"
        title="Extracción de datos"
        subtitle="Indica un periodo y consulta las incidencias creadas en él, su distribución y los tiempos de resolución."
      >
        <template #actions>
          <button type="button" class="btn btn-primary" :disabled="!report || report.totalCreated === 0" @click="exportCsv">
            <i class="ti ti-download"></i> Exportar CSV
          </button>
        </template>
      </PageHeader>

      <section class="card-panel report-controls">
        <div class="report-dates">
          <div class="report-date-field">
            <label for="report-from" class="form-label">Desde</label>
            <input id="report-from" v-model="from" type="date" class="form-control" :max="to || undefined" />
          </div>
          <div class="report-date-field">
            <label for="report-to" class="form-label">Hasta</label>
            <input id="report-to" v-model="to" type="date" class="form-control" :min="from || undefined" />
          </div>
          <div class="report-presets" role="group" aria-label="Periodos rápidos">
            <button
              v-for="preset in presets"
              :key="preset.key"
              type="button"
              class="btn btn-sm"
              :class="isActivePreset(preset) ? 'btn-soft-primary' : 'btn-white'"
              @click="applyPreset(preset)"
            >
              {{ preset.label }}
            </button>
          </div>
        </div>
        <div class="d-flex flex-wrap gap-2 align-items-center">
          <span class="tag teal"><i class="ti ti-shield-check"></i> Administradores y responsables</span>
          <span v-if="report" class="tag"><i class="ti ti-calendar-event"></i> {{ rangeLabel }}</span>
        </div>
      </section>

      <div v-if="error" class="soft-note warning">
        <i class="ti ti-alert-triangle"></i>
        <span>{{ error }}</span>
      </div>

      <template v-else-if="report">
        <div v-if="report.totalCreated === 0" class="soft-note mb-3">
          <i class="ti ti-info-circle"></i>
          <span>No se crearon incidencias entre el {{ rangeLabel }}. Prueba a ampliar el periodo.</span>
        </div>

        <section class="stats-grid" aria-label="Indicadores del periodo">
          <article class="stat-card">
            <span class="stat-icon blue"><i class="ti ti-file-plus"></i></span>
            <div class="stat-text">
              <span class="stat-label">Incidencias creadas</span>
              <span class="stat-value">{{ report.totalCreated }}</span>
              <span class="stat-hint">En el periodo seleccionado</span>
            </div>
          </article>
          <article class="stat-card">
            <span class="stat-icon green"><i class="ti ti-circle-check"></i></span>
            <div class="stat-text">
              <span class="stat-label">Cerradas</span>
              <span class="stat-value">{{ report.resolutionTime.closedCount }}</span>
              <span class="stat-hint">De las creadas en el periodo</span>
            </div>
          </article>
          <article class="stat-card">
            <span class="stat-icon violet"><i class="ti ti-clock"></i></span>
            <div class="stat-text">
              <span class="stat-label">Tiempo medio de resolución</span>
              <span class="stat-value">
                {{ report.resolutionTime.closedCount ? formatDuration(report.resolutionTime.averageHours) : '—' }}
              </span>
              <span class="stat-hint">Desde la creación hasta el cierre</span>
            </div>
          </article>
          <article class="stat-card">
            <span class="stat-icon amber"><i class="ti ti-hourglass"></i></span>
            <div class="stat-text">
              <span class="stat-label">Tiempo mediano</span>
              <span class="stat-value">
                {{ report.resolutionTime.closedCount ? formatDuration(report.resolutionTime.medianHours) : '—' }}
              </span>
              <span class="stat-hint">La mitad se cerró antes de ese tiempo</span>
            </div>
          </article>
        </section>

        <div class="report-grid">
          <!-- Por tipología -->
          <section class="card-panel">
            <div class="card-panel-header">
              <div>
                <h2 class="card-panel-title"><i class="ti ti-tags"></i> Incidencias por tipología</h2>
                <p class="card-panel-subtitle">Distribución de las incidencias creadas en el periodo.</p>
              </div>
              <span class="count-chip">{{ report.byTypology.length }}</span>
            </div>
            <div class="card-panel-body">
              <div v-if="report.byTypology.length" class="bar-list">
                <div v-for="(row, index) in report.byTypology" :key="row.typology_id">
                  <div class="bar-row-head">
                    <span :title="row.typology_name">{{ row.typology_name }}</span>
                    <span>{{ row.total }} · {{ pct(row.total, report.totalCreated) }} %</span>
                  </div>
                  <div class="bar-track">
                    <div
                      class="bar-fill"
                      :style="{ width: barWidth(row.total, maxTypology), background: BAR_COLORS[index % BAR_COLORS.length] }"
                    ></div>
                  </div>
                </div>
              </div>
              <EmptyState v-else icon="ti-tags-off" title="Sin datos por tipología" text="No hay incidencias creadas en este periodo." />
            </div>
          </section>

          <!-- Por situación -->
          <section class="card-panel">
            <div class="card-panel-header">
              <div>
                <h2 class="card-panel-title"><i class="ti ti-activity"></i> Incidencias por situación</h2>
                <p class="card-panel-subtitle">Estado actual de las incidencias creadas en el periodo.</p>
              </div>
              <span class="count-chip">{{ report.totalCreated }}</span>
            </div>
            <div class="card-panel-body">
              <div class="status-breakdown">
                <div class="donut" :style="donutStyle" role="img" :aria-label="`Total: ${report.totalCreated} incidencias`">
                  <div class="donut-hole">
                    <strong>{{ report.totalCreated }}</strong>
                    <span>creadas</span>
                  </div>
                </div>
                <div class="legend-list">
                  <div v-for="row in report.byStatus" :key="row.status" class="legend-row">
                    <span class="legend-swatch" :style="{ background: STATUS_COLORS[row.status] }"></span>
                    <span class="legend-row-name">{{ row.label }}</span>
                    <span class="legend-row-value">{{ row.total }}</span>
                    <span class="legend-row-pct">{{ pct(row.total, report.totalCreated) }} %</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- Por causa de resolución -->
          <section class="card-panel">
            <div class="card-panel-header">
              <div>
                <h2 class="card-panel-title"><i class="ti ti-clipboard-check"></i> Incidencias por causa de resolución</h2>
                <p class="card-panel-subtitle">Resolución elegida por la persona asignada al proponer el cierre.</p>
              </div>
              <span class="count-chip">{{ report.byResolution.length }}</span>
            </div>
            <div class="card-panel-body">
              <div v-if="report.byResolution.length" class="bar-list">
                <div v-for="row in report.byResolution" :key="row.resolution_id">
                  <div class="bar-row-head">
                    <span :title="row.resolution_name">{{ row.resolution_name }}</span>
                    <span>{{ row.total }} · {{ pct(row.total, report.totalCreated) }} %</span>
                  </div>
                  <div class="bar-track">
                    <div
                      class="bar-fill"
                      :style="{
                        width: barWidth(row.total, maxResolution),
                        background: row.resolution_id === 0 ? '#c3c9da' : '#8b5cf6',
                      }"
                    ></div>
                  </div>
                </div>
              </div>
              <EmptyState v-else icon="ti-clipboard-off" title="Sin datos de resolución" text="No hay incidencias creadas en este periodo." />
            </div>
          </section>

          <!-- Tiempo de resolución -->
          <section class="card-panel">
            <div class="card-panel-header">
              <div>
                <h2 class="card-panel-title"><i class="ti ti-clock-check"></i> Tiempo de resolución</h2>
                <p class="card-panel-subtitle">Solo incidencias cerradas creadas dentro del periodo.</p>
              </div>
              <span class="count-chip accent">{{ report.resolutionTime.closedCount }} cerradas</span>
            </div>
            <div class="card-panel-body">
              <div class="time-metrics two-cols">
                <div v-for="metric in summaryMetrics" :key="metric.label" class="time-metric">
                  <span><i class="ti" :class="metric.icon"></i> {{ metric.label }}</span>
                  <strong>{{ metric.value }}</strong>
                </div>
              </div>
              <div class="soft-note">
                <i class="ti ti-info-circle"></i>
                <span>
                  El tiempo se calcula desde la creación de la incidencia hasta su cierre confirmado por el originante.
                  Si una propuesta de cierre se rechaza, el tiempo sigue contando hasta el cierre definitivo.
                </span>
              </div>
            </div>
          </section>

          <!-- Detalle de tiempos -->
          <section class="card-panel span-2">
            <div class="card-panel-header">
              <div>
                <h2 class="card-panel-title"><i class="ti ti-table"></i> Detalle de incidencias cerradas</h2>
                <p class="card-panel-subtitle">Incidencias creadas en el periodo que ya están cerradas, con su tiempo de resolución.</p>
              </div>
              <span class="count-chip">{{ report.resolutionTime.incidents.length }}</span>
            </div>
            <div class="card-panel-body">
              <div v-if="report.resolutionTime.incidents.length" class="report-table-wrap">
                <table class="report-table">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Incidencia</th>
                      <th>Departamento</th>
                      <th>Resolución</th>
                      <th>Creada</th>
                      <th>Cerrada</th>
                      <th class="num">Tiempo</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="item in report.resolutionTime.incidents" :key="item.id">
                      <td><RouterLink :to="`/incidencias/${item.id}`" class="cell-code">{{ item.code }}</RouterLink></td>
                      <td>
                        <RouterLink :to="`/incidencias/${item.id}`" class="fw-650 text-ink">{{ item.title }}</RouterLink>
                        <span class="cell-sub">{{ item.typology_name }}</span>
                      </td>
                      <td style="white-space: nowrap">{{ item.department_name }}</td>
                      <td>{{ item.resolution_name || '—' }}</td>
                      <td style="white-space: nowrap">{{ formatDateTime(item.created_at) }}</td>
                      <td style="white-space: nowrap">{{ formatDateTime(item.closed_at) }}</td>
                      <td class="num"><span class="tag teal">{{ formatDuration(item.hours) }}</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <EmptyState
                v-else
                icon="ti-hourglass-empty"
                title="Todavía no hay incidencias cerradas en este periodo"
                text="El tiempo de resolución se calcula cuando el originante confirma el cierre de una incidencia creada en el periodo seleccionado."
              />
            </div>
          </section>
        </div>
      </template>

      <div v-else class="card-panel loading-screen" style="min-height: 220px">
        <div>
          <div class="spinner"></div>
          Calculando la extracción…
        </div>
      </div>
    </template>
  </div>
</template>
