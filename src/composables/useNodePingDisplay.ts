import type { MaybeRefOrGetter } from 'vue'
import type { NodePingTaskLatency } from '@/composables/useNodePingStats'
import type { PingTaskInfo } from '@/utils/rpc'
import { computed, onScopeDispose, ref, shallowRef, toValue, watch } from 'vue'
import { normalizeTaskId, useNodePingStats } from '@/composables/useNodePingStats'
import { PING_SUMMARY_MAX_COUNT } from '@/constants/load'
import { loadPingMetricStats, loadPublicPingTasks } from '@/services/metrics.service'
import { useAppStore } from '@/stores/app'
import { formatDateTime } from '@/utils/helper'

export type NodePingMetric = 'latency' | 'loss'

export interface NodePingBar {
  key: string
  className: string
  tooltip: string
}

// 首页卡片单柱状图：一根柱同时表达延迟（基线上柱高）与丢包（基线下小柱）。
export interface NodePingChartBar {
  key: string
  heightPct: number
  className: string
  lossHeightPct: number
  lossClassName: string
  tooltip: string
}

interface UseNodePingDisplayOptions {
  enabled?: MaybeRefOrGetter<boolean>
  online?: MaybeRefOrGetter<boolean>
  lastReportAt?: MaybeRefOrGetter<string | undefined>
  loadingDisplayText?: string
  emptyDisplayText?: string
  loadingPanelTooltipText?: Partial<Record<NodePingMetric, string>>
  emptyPanelTooltipText?: Partial<Record<NodePingMetric, string>>
}

const SHORT_NAME_PREFIX = /^山东/
const SHORT_NAME_EDU = /教育网/
const SHORT_NAME_IPV6 = /\s*IPv6/i
const V6_TASK_NAME = /v6|ipv6/i
const EMPTY_PING_BAR_COUNT = 24
// 首页柱状图窗口：后端保留时长允许时拉到近 24 小时、逐小时 24 桶，
// 与 DStatus 首页同口径（昼夜变化形状可见）；保留更短时按保留时长缩窗。
const TASK_PING_MAX_WINDOW_HOURS = 24
const RECENT_LOSS_REFRESH_INTERVAL_MS = 60_000

function chartBucketCount(windowHours: number): number {
  return windowHours >= TASK_PING_MAX_WINDOW_HOURS ? 24 : 20
}

function formatBucketInterval(bucketStart: number, bucketEnd: number, now: number): string {
  const sameDay = new Date(bucketStart).toDateString() === new Date(now).toDateString()
  const start = formatDateTime(new Date(bucketStart), sameDay ? 'HH:mm' : 'MM-DD HH:mm')
  return `${start}–${formatDateTime(new Date(bucketEnd), 'HH:mm')}`
}
const pingTaskCatalog = shallowRef<PingTaskInfo[]>([])
let pingTaskCatalogLoadedAt = 0
let pingTaskCatalogPromise: Promise<void> | null = null

function ensurePingTaskCatalog(): Promise<void> {
  if (Date.now() - pingTaskCatalogLoadedAt < 300_000)
    return Promise.resolve()
  if (pingTaskCatalogPromise)
    return pingTaskCatalogPromise

  pingTaskCatalogPromise = loadPublicPingTasks()
    .then((tasks) => {
      pingTaskCatalog.value = [...tasks].sort((left, right) =>
        (left.weight ?? left.id) - (right.weight ?? right.id) || left.id - right.id,
      )
      pingTaskCatalogLoadedAt = Date.now()
    })
    .catch(() => {})
    .finally(() => {
      pingTaskCatalogPromise = null
    })
  return pingTaskCatalogPromise
}

// 柱色只由丢包/告警驱动，不按延迟绝对值染色：境外节点稳定 150–280ms
// 是线路常态，不是故障，旧分档（>160 橙、>200 红）会把整排柱子染红。
// 与 DStatus 首页一致：无丢包翡翠绿、丢包 >0 琥珀、≥5% 红、全丢包红。
function getLossSeverityClass(loss: number | null): string {
  if (loss === null || loss <= 0)
    return 'bg-signal-2'
  if (loss >= 5)
    return 'bg-signal-5 ping-signal-pattern-4'
  return 'bg-signal-4 ping-signal-pattern-3'
}

function getLossBarClass(loss: number): string {
  return loss >= 5 ? 'bg-signal-5' : 'bg-signal-4'
}

function bucketizeHistory(history: NodePingTaskLatency['history'], now: number, windowHours: number) {
  const windowMs = windowHours * 3_600_000
  const barCount = chartBucketCount(windowHours)
  const windowStart = now - windowMs
  const bucketDuration = windowMs / barCount
  const buckets: NodePingTaskLatency['history'][] = []
  for (let index = 0; index < barCount; index++)
    buckets.push([])

  for (const point of history) {
    const timestamp = new Date(point.time).getTime()
    if (!Number.isFinite(timestamp) || timestamp < windowStart || timestamp > now)
      continue
    const index = Math.min(barCount - 1, Math.floor((timestamp - windowStart) / bucketDuration))
    buckets[index]?.push(point)
  }
  return { buckets, windowStart, bucketDuration }
}

function weightedMean(entries: Array<{ value: number, weight?: number }>): number | null {
  let sum = 0
  let weightSum = 0
  for (const entry of entries) {
    const weight = typeof entry.weight === 'number' && entry.weight > 0 ? entry.weight : 1
    sum += entry.value * weight
    weightSum += weight
  }
  return weightSum ? sum / weightSum : null
}

function buildTaskBars(history: NodePingTaskLatency['history'], metric: NodePingMetric, now: number, offlineSince: number | null, windowHours: number): NodePingBar[] {
  const { buckets, windowStart, bucketDuration } = bucketizeHistory(history, now, windowHours)

  return buckets.map((points, index) => {
    const bucketStart = windowStart + index * bucketDuration
    const bucketEnd = bucketStart + bucketDuration
    const interval = formatBucketInterval(bucketStart, bucketEnd, now)
    const latest = points.at(-1)
    const value = weightedMean(points.flatMap(point => point[metric] === null
      ? []
      : [{ value: point[metric]!, weight: metric === 'latency' ? point.latencyWeight : point.lossWeight }]))
    const bucketLoss = weightedMean(points.flatMap(point => point.loss === null ? [] : [{ value: point.loss, weight: point.lossWeight }]))
    const offlineGap = !points.length && offlineSince !== null && bucketEnd > offlineSince
    const fullLoss = metric === 'latency' && points.length > 0
      && points.every(point => point.loss !== null && point.loss >= 100 - 1e-6)

    return {
      key: `task-${metric}-${index}`,
      className: !points.length ? offlineGap ? 'bg-destructive/55' : 'bg-muted-foreground/10' : fullLoss ? getLossSeverityClass(100) : value === null ? 'bg-muted-foreground/15' : getLossSeverityClass(metric === 'latency' ? bucketLoss : value),
      tooltip: !latest
        ? `${interval}\n${offlineGap ? '节点离线，未收到探测记录' : '无采样数据'}`
        : `${interval}\n采样 ${formatDateTime(latest.time, 'HH:mm:ss')}\n${fullLoss ? '全部丢包，未取得有效延迟' : value === null ? '无采样数据' : metric === 'latency' ? `${Math.round(value)} ms` : `丢包 ${value.toFixed(1)}%`}`,
    }
  })
}

// 单图柱状图：近 24 小时逐小时 24 桶（保留时长不足时缩窗），柱高用统一量程
// sqrt(延迟ms / 600)（600ms 满格、封顶 100%：50ms≈29%、200ms≈58%、
// 290ms≈70%、360ms≈77%，境外节点不再近满格，平方根让国内 10–60ms 也有
// 可辨高度差），所有线路同一把尺可横向比较；最小可见高度保留 10% 下限。
// 柱色只看丢包（无丢包绿、>0 琥珀、≥5% 红），不按延迟染红境外节点。
// 丢包在基线下按 10% 满格、最小 30% 画小柱（>0 琥珀、≥5% 红，与 DStatus
// 同量程）；全丢包柱变红矮柱。容器 22px 内延迟区 14px + 基线 1px +
// 丢包区 7px（NodeCard 定位）。
function buildTaskChartBars(history: NodePingTaskLatency['history'], now: number, offlineSince: number | null, windowHours: number): NodePingChartBar[] {
  const { buckets, windowStart, bucketDuration } = bucketizeHistory(history, now, windowHours)

  const stats = buckets.map((points) => {
    return {
      points,
      latency: weightedMean(points.flatMap(point => typeof point.latency === 'number' && point.latency > 0
        ? [{ value: point.latency, weight: point.latencyWeight }]
        : [])),
      loss: weightedMean(points.flatMap(point => point.loss === null ? [] : [{ value: point.loss, weight: point.lossWeight }])),
    }
  })
  return stats.map((item, index) => {
    const bucketStart = windowStart + index * bucketDuration
    const bucketEnd = bucketStart + bucketDuration
    const interval = formatBucketInterval(bucketStart, bucketEnd, now)
    const latest = item.points.at(-1)
    const offlineGap = !item.points.length && offlineSince !== null && bucketEnd > offlineSince
    const fullLoss = item.points.length > 0 && item.latency === null
      && item.points.every(point => point.loss !== null && point.loss >= 100 - 1e-6)

    return {
      key: `task-chart-${index}`,
      heightPct: item.latency === null ? fullLoss || offlineGap ? 18 : 6 : Math.max(10, Math.min(100, Math.sqrt(item.latency / 600) * 100)),
      className: !item.points.length
        ? offlineGap ? 'bg-destructive/55' : 'bg-muted-foreground/15'
        : fullLoss ? getLossSeverityClass(100) : item.latency === null ? 'bg-muted-foreground/20' : getLossSeverityClass(item.loss),
      lossHeightPct: item.loss === null || item.loss <= 0 ? 0 : Math.max(30, Math.min(100, (item.loss / 10) * 100)),
      lossClassName: getLossBarClass(item.loss ?? 0),
      tooltip: !latest
        ? `${interval}\n${offlineGap ? '节点离线，未收到探测记录' : '无采样数据'}`
        : `${interval}\n采样 ${formatDateTime(latest.time, 'HH:mm:ss')}\n${fullLoss ? '全部丢包，未取得有效延迟' : item.latency === null ? '无采样数据' : `${Math.round(item.latency)} ms`}${item.loss !== null && item.loss > 0 ? `\n丢包 ${item.loss.toFixed(1)}%` : ''}`,
    }
  })
}

export function useNodePingDisplay(
  uuid: MaybeRefOrGetter<string>,
  options: UseNodePingDisplayOptions = {},
) {
  const appStore = useAppStore()

  const pingStatsEnabled = computed(() => {
    if (toValue(options.enabled) === false)
      return false
    if (appStore.publicSettings?.record_enabled === false)
      return false
    return appStore.publicSettings?.ping_record_preserve_time !== 0
  })

  // 柱状图窗口：后端保留时长（ping_record_preserve_time，小时）允许时取
  // 近 24 小时，与 DStatus 首页逐小时 24 桶同口径；保留更短则按保留时长，
  // 字段缺失时保守回退 1 小时（旧行为）。
  const pingStatsHours = computed(() => {
    const preserveTime = appStore.publicSettings?.ping_record_preserve_time
    if (typeof preserveTime === 'number' && preserveTime > 0)
      return Math.min(preserveTime, TASK_PING_MAX_WINDOW_HOURS)
    return 1
  })

  const pingStats = useNodePingStats(uuid, {
    hours: pingStatsHours,
    enabled: pingStatsEnabled,
    maxCount: PING_SUMMARY_MAX_COUNT,
  })

  watch(pingStatsEnabled, (enabled) => {
    if (enabled)
      void ensurePingTaskCatalog()
  }, { immediate: true })

  // 卡片丢包率保持「近 1 小时」口径不变：柱状图窗口拉长到 24 小时后，
  // task.loss 是 24 小时均值会稀释近期丢包，故另发一个轻量 stats 请求
  // （只回汇总、无序列，约 2KB/节点）取近 1 小时逐任务丢包率。
  // metric stats 不可用（旧后端）时回退窗口均值，文案同步改窗口口径。
  const recentLossByTaskId = shallowRef<Map<number, number | null> | null>(null)
  let recentLossRequestSeq = 0

  async function refreshRecentLoss(): Promise<void> {
    const nodeUuid = toValue(uuid)
    if (!pingStatsEnabled.value || !nodeUuid.trim() || pingStatsHours.value <= 1)
      return
    const seq = ++recentLossRequestSeq
    try {
      const result = await loadPingMetricStats({
        entity_id: nodeUuid,
        hours: 1,
        max_points: PING_SUMMARY_MAX_COUNT,
      })
      if (seq !== recentLossRequestSeq || toValue(uuid) !== nodeUuid)
        return
      const map = new Map<number, number | null>()
      for (const stat of result.stats ?? []) {
        if (stat.entity_id !== nodeUuid)
          continue
        map.set(
          normalizeTaskId(stat.task_id),
          stat.total > 0 && !stat.loss_approximate && typeof stat.loss === 'number' && Number.isFinite(stat.loss)
            ? stat.loss
            : null,
        )
      }
      recentLossByTaskId.value = map.size ? map : null
    }
    catch {
      if (seq === recentLossRequestSeq)
        recentLossByTaskId.value = null
    }
  }

  watch(
    () => [toValue(uuid), pingStatsEnabled.value, pingStatsHours.value] as const,
    () => {
      recentLossByTaskId.value = null
      void refreshRecentLoss()
    },
    { immediate: true },
  )
  const recentLossTimer = setInterval(() => {
    void refreshRecentLoss()
  }, RECENT_LOSS_REFRESH_INTERVAL_MS)
  onScopeDispose(() => {
    clearInterval(recentLossTimer)
    recentLossRequestSeq++
  })

  // 丢包率文案口径：近 1 小时 stats 拿到时标「近1小时」，否则标窗口时长。
  const lossWindowLabel = computed(() =>
    pingStatsHours.value <= 1 || recentLossByTaskId.value
      ? '近1小时'
      : `近${pingStatsHours.value}小时`,
  )

  const taskLatencyItems = computed(() => {
    if (!pingStatsEnabled.value)
      return []

    const now = Date.now()
    const offline = toValue(options.online) === false
    const lastReport = toValue(options.lastReportAt)
    const lastReportTime = lastReport ? new Date(lastReport).getTime() : Number.NaN
    const offlineSince = offline && Number.isFinite(lastReportTime) ? lastReportTime : null
    const nodeUuid = toValue(uuid)
    const measured = new Map(pingStats.taskLatencies.value.map(task => [task.taskId, task]))
    const configured = pingTaskCatalog.value.filter(task =>
      task.default_on === true || task.clients?.includes(nodeUuid) || measured.has(task.id),
    )
    const ordered = [
      ...configured.map(task => ({ ...measured.get(task.id), taskId: task.id, name: task.name?.trim() || measured.get(task.id)?.name || `Task ${task.id}` })),
      ...pingStats.taskLatencies.value.filter(task => !configured.some(configuredTask => configuredTask.id === task.taskId)),
    ]
    // 首页只显示 v4 三列（Home/电信/教育网）：v6 目标（联通v6/电信v6/教育网v6）
    // 从首页移除，只在节点详情/网络质量里显示——那里走 PingChart/LoadChart
    // 独立取数，不经这里，ping 任务与详情数据都不动。常用线路按固定顺序在前，
    // 其余 v4 目标保持后端顺序垫后，最多三列保证每卡一行三列、等高齐平。
    const preferredOrder = ['Home', '山东电信', '教育网']
    const rank = (name: string) => {
      const index = preferredOrder.indexOf(name.trim())
      return index === -1 ? preferredOrder.length : index
    }
    ordered.sort((left, right) => rank(left.name) - rank(right.name))

    const visible = ordered.filter(task => !V6_TASK_NAME.test(task.name)).slice(0, 3)

    return visible.map((task) => {
      // 近 1 小时丢包率优先（口径不变）；拿不到时回退窗口均值。
      const recentLoss = recentLossByTaskId.value?.get(task.taskId)
      const loss = recentLoss !== undefined ? recentLoss : task.loss
      return {
        taskId: task.taskId,
        name: task.name,
        // 窄列短名：去掉地区前缀与「网」字，全名保留在 title/aria-label。
        shortName: task.name.replace(SHORT_NAME_PREFIX, '').replace(SHORT_NAME_EDU, '教育').replace(SHORT_NAME_IPV6, 'v6'),
        status: offline ? 'offline' : task.status ?? 'no-data',
        display: offline ? '离线' : task.status === 'loss' ? '丢包' : task.latency === null || task.latency === undefined ? '无数据' : `${Math.round(task.latency)} ms`,
        lossDisplay: offline ? '—' : loss === null || loss === undefined ? '—' : `${loss.toFixed(1)}%`,
        lossWindowLabel: lossWindowLabel.value,
        chartWindowLabel: `近${pingStatsHours.value}小时`,
        chartBars: buildTaskChartBars(task.history ?? [], now, offlineSince, pingStatsHours.value),
      }
    })
  })

  const taskLatencyTooltip = computed(() => {
    const offlineNote = toValue(options.online) === false
      ? `节点离线，最后上报 ${formatDateTime(toValue(options.lastReportAt))}\n`
      : ''
    return offlineNote + taskLatencyItems.value.map(task => `${task.name}：最近延迟 ${task.display}，${task.lossWindowLabel}丢包 ${task.lossDisplay}`).join('\n')
  })

  function buildPingBars(metric: NodePingMetric): NodePingBar[] {
    const points = pingStats.history.value
    const offline = toValue(options.online) === false
    if (!points.length && !offline)
      return []

    const lastReport = toValue(options.lastReportAt)
    const lastReportTime = lastReport ? new Date(lastReport).getTime() : Number.NaN
    const offlineSince = offline && Number.isFinite(lastReportTime) ? lastReportTime : null
    return buildTaskBars(points, metric, Date.now(), offlineSince, pingStatsHours.value)
  }

  function buildEmptyPingBars(metric: NodePingMetric): NodePingBar[] {
    const tooltip = pingStats.loading.value
      ? '加载中'
      : pingStats.error.value
        ? '加载失败'
        : !pingStatsEnabled.value
            ? '未启用记录'
            : metric === 'latency'
              ? '无采样数据'
              : '无采样数据'

    return Array.from({ length: chartBucketCount(pingStatsHours.value) || EMPTY_PING_BAR_COUNT }, (_, index) => ({
      key: `${metric}-empty-${index}`,
      className: 'bg-muted-foreground/10',
      tooltip,
    }))
  }

  const latencyBars = computed(() => buildPingBars('latency'))
  const lossBars = computed(() => buildPingBars('loss'))
  // 路由跳转/选中切换瞬间 enabled 变 false，会导致节点卡片 ping 数据被清空闪烁。
  // 记忆最后一次有数据的显示，避免降级为占位符（-）。
  const lastLatencyBars = ref<NodePingBar[]>([])
  const lastLossBars = ref<NodePingBar[]>([])
  const lastLatencyText = ref('')
  const lastLossText = ref('')

  const latencyRenderBars = computed(() => {
    if (latencyBars.value.length) {
      lastLatencyBars.value = latencyBars.value
      return latencyBars.value
    }
    if (lastLatencyBars.value.length)
      return lastLatencyBars.value
    return buildEmptyPingBars('latency')
  })
  const lossRenderBars = computed(() => {
    if (lossBars.value.length) {
      lastLossBars.value = lossBars.value
      return lossBars.value
    }
    if (lastLossBars.value.length)
      return lastLossBars.value
    return buildEmptyPingBars('loss')
  })

  const latencyDisplay = computed(() => {
    if (pingStats.hasData.value) {
      const text = `${Math.round(pingStats.avgLatency.value)} ms`
      lastLatencyText.value = text
      return text
    }
    if (lastLatencyText.value)
      return lastLatencyText.value
    if (pingStats.loading.value)
      return options.loadingDisplayText ?? '加载中'
    return options.emptyDisplayText ?? '-'
  })

  const lossDisplay = computed(() => {
    if (pingStats.hasData.value) {
      const text = `${pingStats.avgLoss.value.toFixed(1)}%`
      lastLossText.value = text
      return text
    }
    if (lastLossText.value)
      return lastLossText.value
    if (pingStats.loading.value)
      return options.loadingDisplayText ?? '加载中'
    return options.emptyDisplayText ?? '-'
  })

  const latencyPanelTooltip = computed(() => {
    if (!pingStats.hasData.value) {
      if (pingStats.loading.value)
        return options.loadingPanelTooltipText?.latency ?? ''
      return options.emptyPanelTooltipText?.latency ?? ''
    }
    return `近${pingStatsHours.value}小时平均延迟 ${Math.round(pingStats.avgLatency.value)} ms`
  })

  const lossPanelTooltip = computed(() => {
    if (!pingStats.hasData.value) {
      if (pingStats.loading.value)
        return options.loadingPanelTooltipText?.loss ?? ''
      return options.emptyPanelTooltipText?.loss ?? ''
    }

    const volatility = pingStats.avgVolatility.value > 0
      ? `，平均波动 ${pingStats.avgVolatility.value.toFixed(2)}`
      : ''
    return `近${pingStatsHours.value}小时平均丢包 ${pingStats.avgLoss.value.toFixed(1)}%${volatility}`
  })

  return {
    pingStats,
    pingStatsEnabled,
    pingStatsHours,
    latencyRenderBars,
    lossRenderBars,
    latencyDisplay,
    lossDisplay,
    latencyPanelTooltip,
    lossPanelTooltip,
    taskLatencyItems,
    taskLatencyTooltip,
  }
}
