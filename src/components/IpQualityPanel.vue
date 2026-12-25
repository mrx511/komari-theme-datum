<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { CardX } from '@/components/ui/card-x'

/**
 * IP 质量面板（可选增强）。
 * 数据来自站长自建聚合 JSON（节点定时跑 ip-quality 后回传、脱敏），
 * 按节点名匹配；拉取失败或无此节点数据时整块静默不渲染，不影响详情页。
 */
const props = defineProps<{ nodeName: string, url: string }>()

type Dict = Record<string, any>

const DB_LABELS: Record<string, string> = {
  ippure: 'IPPure',
  ipforai: 'IPForAI',
  ipregistry: 'IPRegistry',
  ip2proxy: 'IP2Proxy',
  scamalytics: 'Scamalytics',
  ipwhois: 'IPWhois',
  ipinfo: 'IPinfo',
  ipquery: 'IPQuery',
  ipapi: 'IP-API',
}
const TYPE_LABELS: Record<string, string> = {
  isp: '家宽 ISP',
  isp_network: '家宽 ISP',
  fixed_broadband: '固定宽带',
  hosting: '机房托管',
  datacenter: '数据中心',
  public_cloud: '公有云',
  business: '商业',
  mobile: '移动网络',
  education: '教育网',
  government: '政府',
}
const SCORE_FIELDS: [string, string][] = [
  ['ippureFraudScore', 'IPPure'],
  ['scamalyticsScore', 'Scamalytics'],
  ['ipforaiRiskScore', 'IPForAI'],
  ['ipqueryRiskScore', 'IPQuery'],
]
const FACTOR_FIELDS: [string, string][] = [
  ['proxy', '代理'],
  ['tor', 'Tor'],
  ['vpn', 'VPN'],
  ['server', '服务器'],
  ['abuse', '滥用'],
  ['bot', '机器人'],
]
const UNLOCK_GROUPS: [string, string][] = [
  ['global', '全球流媒体'],
  ['ai', 'AI 服务'],
  ['regional', '地区流媒体'],
]

const cache = new Map<string, Promise<Dict | null>>()
function loadAggregate(url: string): Promise<Dict | null> {
  let p = cache.get(url)
  if (!p) {
    p = fetch(url, { headers: { accept: 'application/json' } })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null)
    cache.set(url, p)
  }
  return p
}

const node = ref<Dict | null>(null)
const loaded = ref(false)
const family = ref<'ipv4' | 'ipv6'>('ipv4')

async function load() {
  loaded.value = false
  node.value = null
  if (!props.url || !props.nodeName) {
    loaded.value = true
    return
  }
  const data = await loadAggregate(props.url)
  const nodes = (data?.nodes ?? {}) as Dict
  node.value = (nodes[props.nodeName] as Dict) ?? null
  if (node.value && !node.value.ipv4 && node.value.ipv6)
    family.value = 'ipv6'
  loaded.value = true
}
onMounted(load)
watch(() => [props.nodeName, props.url], load)

const report = computed<Dict | null>(() => node.value?.[family.value] ?? null)
const checkedAt = computed<number | null>(() => node.value?.checkedAt ?? null)
const stale = computed(() => checkedAt.value != null && Date.now() / 1000 - checkedAt.value > 48 * 3600)
const checkedText = computed(() => {
  if (!checkedAt.value)
    return ''
  return new Date(checkedAt.value * 1000).toLocaleString('zh-CN', { hour12: false })
})

function text(v: unknown): string {
  return v == null || v === '' ? '—' : String(v)
}
function typeLabel(v: unknown): string {
  if (v == null || v === '')
    return '—'
  return TYPE_LABELS[String(v)] ?? String(v)
}
function scoreLevel(v: unknown): { label: string, cls: string } {
  if (typeof v !== 'number')
    return { label: '无数据', cls: 'text-muted-foreground' }
  if (v < 25)
    return { label: '低风险', cls: 'text-emerald-600' }
  if (v < 50)
    return { label: '中低风险', cls: 'text-lime-600' }
  if (v < 75)
    return { label: '中风险', cls: 'text-amber-600' }
  return { label: '高风险', cls: 'text-red-600' }
}
function factorText(v: unknown): { label: string, cls: string } {
  if (v === true)
    return { label: '是', cls: 'text-amber-600 font-semibold' }
  if (v === false)
    return { label: '否', cls: 'text-muted-foreground' }
  return { label: '—', cls: 'text-muted-foreground/60' }
}
function unlockBadge(r: Dict): { label: string, cls: string } {
  const region = r?.region ? ` ${r.region}` : ''
  switch (r?.status) {
    case 'yes':
      return { label: `解锁${region}`, cls: 'border-emerald-600/30 text-emerald-600' }
    case 'org':
      return { label: `原生${region}`, cls: 'border-emerald-600/30 text-emerald-600' }
    case 'limited':
      return { label: `受限${region}`, cls: 'border-amber-600/40 text-amber-600' }
    case 'cn':
      return { label: '中国', cls: 'border-amber-600/40 text-amber-600' }
    case 'bad':
      return { label: '风险拦截', cls: 'border-red-600/40 text-red-600' }
    case 'noipv6':
      return { label: '无 IPv6', cls: 'border-border text-muted-foreground' }
    default:
      return { label: '未解锁', cls: 'border-border text-muted-foreground' }
  }
}

const basicRows = computed<[string, string][]>(() => {
  const b = report.value?.basic ?? {}
  const geo = (g: Dict | null | undefined) => (g ? text(g.location ?? g.country ?? g.countryCode) : '—')
  return [
    ['ASN', text(b.asn)],
    ['组织', text(b.organization)],
    ['网段归属', text(b.prefixAssignment)],
    ['网段历史', text(b.prefixHistory)],
    ['城市', text(b.city)],
    ['注册地 / 使用地', `${text(b.registeredCountryCode)} / ${text(b.countryCode)}`],
    ['Google 定位', geo(b.googleGeo)],
    ['Meta 定位', geo(b.metaGeo)],
    ['原生 IP', b.isNative == null ? '—' : b.isNative ? '是' : '否'],
    ['所有权', typeLabel(b.ownership)],
    ['时区', text(b.timezone)],
  ]
})
const typeRows = computed(() =>
  Object.entries(report.value?.types ?? {}).map(([db, t]: [string, any]) => ({
    db: DB_LABELS[db] ?? db,
    usage: typeLabel(t?.usage),
    company: typeLabel(t?.company),
  })),
)
const factorRows = computed(() =>
  Object.entries(report.value?.factors ?? {}).map(([db, f]: [string, any]) => ({
    db: DB_LABELS[db] ?? db,
    region: text(f?.region),
    cells: FACTOR_FIELDS.map(([key]) => factorText(f?.[key])),
  })),
)
const mailRows = computed<[string, string][]>(() => {
  const m = report.value?.mail ?? {}
  const dnsbl = m.dnsbl
    ? `查 ${m.dnsbl.checked} · 干净 ${m.dnsbl.clean} · 标记 ${m.dnsbl.marked} · 列入 ${m.dnsbl.listed}`
    : '—'
  return [
    ['25 端口出站', m.port25Outbound === 'ok' ? '畅通' : m.port25Outbound === 'block' ? '阻断' : text(m.port25Outbound)],
    ['FCrDNS', m.fcrdns === 'match' ? '匹配' : m.fcrdns === 'mismatch' ? '不匹配' : m.fcrdns === 'missing' ? '缺失' : text(m.fcrdns)],
    ['DNSBL', dnsbl],
  ]
})
</script>

<template>
  <CardX
    v-if="loaded && node" title="IP 质量" size="small"
    class="group bg-card border-border hover:bg-secondary transition-all rounded-xl"
  >
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex rounded-md border border-border overflow-hidden text-[13px] font-semibold">
          <button
            type="button" class="px-3 py-1.5 transition-colors"
            :class="family === 'ipv4' ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'"
            @click="family = 'ipv4'"
          >
            IPv4
          </button>
          <button
            type="button" class="px-3 py-1.5 transition-colors"
            :class="family === 'ipv6' ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'"
            @click="family = 'ipv6'"
          >
            IPv6
          </button>
        </div>
        <span class="text-[12.5px] text-muted-foreground">检测于 {{ checkedText }}</span>
        <span v-if="stale" class="text-[12.5px] font-semibold text-amber-600">数据已超过 48 小时未更新</span>
      </div>

      <p v-if="!report" class="text-sm text-muted-foreground">
        该节点未检测到 {{ family === 'ipv6' ? 'IPv6' : 'IPv4' }} 出口（无地址或未启用）。
      </p>

      <template v-else>
        <!-- 基础信息 -->
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          <div
            v-for="[label, value] in basicRows" :key="label"
            class="min-w-0 flex flex-col gap-1 rounded-sm bg-slate-500/5 p-2"
          >
            <span class="text-[12.5px] font-semibold text-muted-foreground">{{ label }}</span>
            <span class="text-[13.5px] leading-snug break-words">{{ value }}</span>
          </div>
        </div>

        <!-- 多库 IP 类型 -->
        <div v-if="typeRows.length" class="overflow-x-auto">
          <h4 class="text-[13px] font-bold mb-2">
            IP 类型（多数据库）
          </h4>
          <table class="w-full text-[13px] border-collapse">
            <thead>
              <tr class="text-left text-muted-foreground border-b border-border">
                <th class="py-1.5 pr-3 font-semibold">
                  数据库
                </th>
                <th class="py-1.5 pr-3 font-semibold">
                  使用类型
                </th>
                <th class="py-1.5 font-semibold">
                  公司类型
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in typeRows" :key="row.db" class="border-b border-border/50">
                <td class="py-1.5 pr-3 font-semibold">
                  {{ row.db }}
                </td>
                <td class="py-1.5 pr-3">
                  {{ row.usage }}
                </td>
                <td class="py-1.5">
                  {{ row.company }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 风险评分 -->
        <div>
          <h4 class="text-[13px] font-bold mb-2">
            风险评分
          </h4>
          <div class="grid grid-cols-2 xl:grid-cols-4 gap-3">
            <div
              v-for="[key, label] in SCORE_FIELDS" :key="key"
              class="rounded-sm bg-slate-500/5 p-2 flex flex-col gap-1"
            >
              <span class="text-[12.5px] font-semibold text-muted-foreground">{{ label }}</span>
              <span class="text-xl font-bold leading-none">
                {{ typeof report.scores?.[key] === 'number' ? report.scores[key] : '—' }}
                <span class="text-[12.5px] font-semibold" :class="scoreLevel(report.scores?.[key]).cls">
                  {{ scoreLevel(report.scores?.[key]).label }}
                </span>
              </span>
            </div>
          </div>
        </div>

        <!-- 风险因子 -->
        <div v-if="factorRows.length" class="overflow-x-auto">
          <h4 class="text-[13px] font-bold mb-2">
            风险因子
          </h4>
          <table class="w-full text-[13px] border-collapse">
            <thead>
              <tr class="text-left text-muted-foreground border-b border-border">
                <th class="py-1.5 pr-3 font-semibold">
                  数据库
                </th>
                <th class="py-1.5 pr-3 font-semibold">
                  地区
                </th>
                <th v-for="[, label] in FACTOR_FIELDS" :key="label" class="py-1.5 pr-3 font-semibold">
                  {{ label }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in factorRows" :key="row.db" class="border-b border-border/50">
                <td class="py-1.5 pr-3 font-semibold">
                  {{ row.db }}
                </td>
                <td class="py-1.5 pr-3">
                  {{ row.region }}
                </td>
                <td v-for="(cell, i) in row.cells" :key="i" class="py-1.5 pr-3" :class="cell.cls">
                  {{ cell.label }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 解锁矩阵 -->
        <div v-for="[group, label] in UNLOCK_GROUPS" :key="group">
          <template v-if="report.unlock?.[group] && Object.keys(report.unlock[group]).length">
            <h4 class="text-[13px] font-bold mb-2">
              {{ label }}<span v-if="group === 'regional' && report.unlock.regionalSuite" class="ml-2 text-[12px] font-semibold text-muted-foreground">{{ report.unlock.regionalSuite }}</span>
            </h4>
            <div class="flex flex-wrap gap-2">
              <span
                v-for="(r, name) in report.unlock[group]" :key="name"
                class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px]"
                :class="unlockBadge(r as Dict).cls"
              >
                <span class="font-semibold text-foreground">{{ name }}</span>
                {{ unlockBadge(r as Dict).label }}
              </span>
            </div>
          </template>
        </div>

        <!-- 邮件能力 -->
        <div>
          <h4 class="text-[13px] font-bold mb-2">
            邮件能力
          </h4>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div
              v-for="[label, value] in mailRows" :key="label"
              class="rounded-sm bg-slate-500/5 p-2 flex flex-col gap-1"
            >
              <span class="text-[12.5px] font-semibold text-muted-foreground">{{ label }}</span>
              <span class="text-[13.5px]">{{ value }}</span>
            </div>
          </div>
        </div>
      </template>
    </div>
  </CardX>
</template>
