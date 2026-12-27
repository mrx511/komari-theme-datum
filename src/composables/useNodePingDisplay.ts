import type { MaybeRefOrGetter } from 'vue'
import type { NodePingTaskLatency } from '@/composables/useNodePingStats'
import type { PingTaskInfo } from '@/utils/rpc'
import { computed, ref, shallowRef, toValue, watch } from 'vue'
import { useNodePingStats } from '@/composables/useNodePingStats'
import { PING_SUMMARY_MAX_COUNT } from '@/constants/load'
import { loadPublicPingTasks } from '@/services/metrics.service'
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
const EDU_TASK_NAME = /教育/
const EMPTY_PING_BAR_COUNT = 20
const TASK_PING_BAR_COUNT = 20
const TASK_PING_WINDOW_MS = 60 * 60_000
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

function getLatencyToneClass(latency: number): string {
  if (latency <= 60)
    return 'bg-signal-1'
  if (latency <= 100)
    return 'bg-signal-2'
  if (latency <= 160)
    return 'bg-signal-3 ping-signal-pattern-2'
  if (latency <= 200)
    return 'bg-signal-4 ping-signal-pattern-3'
  return 'bg-signal-5 ping-signal-pattern-4'
}

function getLossToneClass(loss: number): string {
  if (loss <= 1)
    return 'bg-signal-1'
  if (loss <= 3)
    return 'bg-signal-2'
  if (loss <= 6)
    return 'bg-signal-3 ping-signal-pattern-2'
  if (loss <= 9)
    return 'bg-signal-4 ping-signal-pattern-3'
  return 'bg-signal-5 ping-signal-pattern-4'
}

function buildTaskBars(history: NodePingTaskLatency['history'], metric: NodePingMetric, now: number, offlineSince: number | null): NodePingBar[] {
  const windowStart = now - TASK_PING_WINDOW_MS
  const bucketDuration = TASK_PING_WINDOW_MS / TASK_PING_BAR_COUNT
  const buckets: NodePingTaskLatency['history'][] = []
  for (let index = 0; index < TASK_PING_BAR_COUNT; index++)
    buckets.push([])

  for (const point of history) {
    const timestamp = new Date(point.time).getTime()
    if (!Number.isFinite(timestamp) || timestamp < windowStart || timestamp > now)
      continue
    const index = Math.min(TASK_PING_BAR_COUNT - 1, Math.floor((timestamp - windowStart) / bucketDuration))
    buckets[index]?.push(point)
  }

  const bucketValues = buckets.map((points) => {
    const valid = points.flatMap(point => point[metric] === null ? [] : [point[metric]!])
    return valid.length ? valid.reduce((sum, current) => sum + current, 0) / valid.length : null
  })

  return Array.from({ length: TASK_PING_BAR_COUNT }, (_, index) => {
    const bucketStart = windowStart + index * bucketDuration
    const bucketEnd = bucketStart + bucketDuration
    const interval = `${formatDateTime(new Date(bucketStart), 'HH:mm')}–${formatDateTime(new Date(bucketEnd), 'HH:mm')}`
    const points = buckets[index] ?? []
    const latest = points.at(-1)
    const value = bucketValues[index] ?? null
    const offlineGap = !points.length && offlineSince !== null && bucketEnd > offlineSince
    const fullLoss = metric === 'latency' && points.length > 0
      && points.every(point => point.loss !== null && point.loss >= 100 - 1e-6)

    return {
      key: `task-${metric}-${index}`,
      className: !points.length ? offlineGap ? 'bg-destructive/55' : 'bg-muted-foreground/10' : fullLoss ? getLossToneClass(100) : value === null ? 'bg-muted-foreground/15' : metric === 'latency' ? getLatencyToneClass(value) : getLossToneClass(value),
      tooltip: !latest
        ? `${interval}\n${offlineGap ? '节点离线，未收到探测记录' : '无采样数据'}`
        : `${interval}\n采样 ${formatDateTime(latest.time, 'HH:mm:ss')}\n${fullLoss ? '全部丢包，未取得有效延迟' : value === null ? '无采样数据' : metric === 'latency' ? `${Math.round(value)} ms` : `丢包 ${value.toFixed(1)}%`}`,
    }
  })
}

// 单图柱状图：近 1 小时 20 桶，柱高按延迟占本任务峰值比例（量程下限 60ms，
// 低延迟线路不虚高），丢包在基线下按 10% 满格画小柱；全丢包柱变红矮柱。
function buildTaskChartBars(history: NodePingTaskLatency['history'], now: number, offlineSince: number | null): NodePingChartBar[] {
  const windowStart = now - TASK_PING_WINDOW_MS
  const bucketDuration = TASK_PING_WINDOW_MS / TASK_PING_BAR_COUNT
  const buckets: NodePingTaskLatency['history'][] = []
  for (let index = 0; index < TASK_PING_BAR_COUNT; index++)
    buckets.push([])

  for (const point of history) {
    const timestamp = new Date(point.time).getTime()
    if (!Number.isFinite(timestamp) || timestamp < windowStart || timestamp > now)
      continue
    const index = Math.min(TASK_PING_BAR_COUNT - 1, Math.floor((timestamp - windowStart) / bucketDuration))
    buckets[index]?.push(point)
  }

  const stats = buckets.map((points) => {
    const latencies = points.flatMap(point => typeof point.latency === 'number' && point.latency > 0 ? [point.latency] : [])
    const losses = points.flatMap(point => point.loss === null ? [] : [point.loss])
    return {
      points,
      latency: latencies.length ? latencies.reduce((sum, current) => sum + current, 0) / latencies.length : null,
      loss: losses.length ? losses.reduce((sum, current) => sum + current, 0) / losses.length : null,
    }
  })
  const scale = Math.max(60, ...stats.flatMap(item => item.latency === null ? [] : [item.latency]))

  return stats.map((item, index) => {
    const bucketStart = windowStart + index * bucketDuration
    const bucketEnd = bucketStart + bucketDuration
    const interval = `${formatDateTime(new Date(bucketStart), 'HH:mm')}–${formatDateTime(new Date(bucketEnd), 'HH:mm')}`
    const latest = item.points.at(-1)
    const offlineGap = !item.points.length && offlineSince !== null && bucketEnd > offlineSince
    const fullLoss = item.points.length > 0 && item.latency === null
      && item.points.every(point => point.loss !== null && point.loss >= 100 - 1e-6)

    return {
      key: `task-chart-${index}`,
      heightPct: item.latency === null ? fullLoss || offlineGap ? 18 : 6 : Math.max(10, Math.min(100, (item.latency / scale) * 100)),
      className: !item.points.length
        ? offlineGap ? 'bg-destructive/55' : 'bg-muted-foreground/15'
        : fullLoss ? getLossToneClass(100) : item.latency === null ? 'bg-muted-foreground/20' : getLatencyToneClass(item.latency),
      lossHeightPct: item.loss === null || item.loss <= 0 ? 0 : Math.max(25, Math.min(100, (item.loss / 10) * 100)),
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

  const pingStatsHours = computed(() => {
    const preserveTime = appStore.publicSettings?.ping_record_preserve_time
    if (typeof preserveTime === 'number' && preserveTime > 0)
      return Math.min(preserveTime, 1)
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
    // 首页卡片两行三列：常用线路按固定顺序在前（第一行 Home/电信/教育网，
    // 第二行 联通v6/电信v6/教育网v6；别名紧跟本名），其余保持后端顺序垫后。
    const preferredOrder = ['Home', '山东电信', '教育网', '山东联通v6', '山东联通', '山东电信v6', '山东电信 IPv6', '教育网v6']
    const rank = (name: string) => {
      const index = preferredOrder.indexOf(name.trim())
      return index === -1 ? preferredOrder.length : index
    }
    ordered.sort((left, right) => rank(left.name) - rank(right.name))

    // 自身不带 v6 的节点不显示 v6 那一行。公开接口不下发节点 IP，
    // 以纯 v6 目标（电信v6/联通v6，AAAA-only）近 1 小时是否有有效采样为信号；
    // 教育网v6 是双栈域名、无 v6 时会回落 IPv4，不能作判断依据。
    const isV6Task = (name: string) => V6_TASK_NAME.test(name)
    const strictV6Tasks = ordered.filter(task => isV6Task(task.name) && !EDU_TASK_NAME.test(task.name))
    // 有效采样必须是 >0 的真实延迟：全丢包时后端延迟序列下发 0，
    // 不能把 0ms 当有效（v1.0.18 误判根因）。样本太少（刚加目标）先不隐藏。
    const hasV6 = strictV6Tasks.some(task =>
      (typeof task.latency === 'number' && task.latency > 0)
      || (task.history ?? []).some(point => typeof point.latency === 'number' && point.latency > 0),
    )
    const strictV6Samples = strictV6Tasks.reduce((sum, task) =>
      sum + (task.history ?? []).filter(point => point.latency !== null || point.loss !== null).length, 0)
    const visible = strictV6Tasks.length && !hasV6 && strictV6Samples >= 5
      ? ordered.filter(task => !isV6Task(task.name))
      : ordered

    return visible.map(task => ({
      taskId: task.taskId,
      name: task.name,
      // 窄列短名：去掉地区前缀与「网」字，全名保留在 title/aria-label。
      shortName: task.name.replace(SHORT_NAME_PREFIX, '').replace(SHORT_NAME_EDU, '教育').replace(SHORT_NAME_IPV6, 'v6'),
      status: offline ? 'offline' : task.status ?? 'no-data',
      display: offline ? '离线' : task.status === 'loss' ? '丢包' : task.latency === null || task.latency === undefined ? '无数据' : `${Math.round(task.latency)} ms`,
      lossDisplay: offline ? '—' : task.loss === null || task.loss === undefined ? '—' : `${task.loss.toFixed(1)}%`,
      chartBars: buildTaskChartBars(task.history ?? [], now, offlineSince),
    }))
  })

  const taskLatencyTooltip = computed(() => {
    const offlineNote = toValue(options.online) === false
      ? `节点离线，最后上报 ${formatDateTime(toValue(options.lastReportAt))}\n`
      : ''
    return offlineNote + taskLatencyItems.value.map(task => `${task.name}：最近延迟 ${task.display}，近1小时丢包 ${task.lossDisplay}`).join('\n')
  })

  function buildPingBars(metric: NodePingMetric): NodePingBar[] {
    const points = pingStats.history.value
    const offline = toValue(options.online) === false
    if (!points.length && !offline)
      return []

    const lastReport = toValue(options.lastReportAt)
    const lastReportTime = lastReport ? new Date(lastReport).getTime() : Number.NaN
    const offlineSince = offline && Number.isFinite(lastReportTime) ? lastReportTime : null
    return buildTaskBars(points, metric, Date.now(), offlineSince)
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

    return Array.from({ length: EMPTY_PING_BAR_COUNT }, (_, index) => ({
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
    return `平均延迟 ${Math.round(pingStats.avgLatency.value)} ms`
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
    return `平均丢包 ${pingStats.avgLoss.value.toFixed(1)}%${volatility}`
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
