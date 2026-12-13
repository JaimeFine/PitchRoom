<script setup lang="ts">
import { appConfig } from '@/config'
import type { SourceMeta } from '@/types/data'
defineProps<{ sources: SourceMeta[]; scope: string }>()
const labels: Record<string,string> = { market: '市场数据', 'api-football': 'API-Football技术统计', 'statsbomb-world-cup': 'StatsBomb世界杯事件', 'statsbomb-laliga': 'StatsBomb西甲事件' }
</script>
<template><section class="data-source-notes" aria-label="数据来源与可用范围"><h2>数据来源与可用范围</h2><p>{{ scope }}</p><p>{{ appConfig.dataMode === 'mock' ? '当前展示本地样例，不使用数据库。' : '当前展示通过 API 读取的已导入样例；统计范围见下方来源。' }}</p><details><summary>查看来源文件与统计口径</summary><article v-for="(source,i) in sources" :key="i"><h3>{{ labels[source.source] || source.source }}</h3><p>来源文件：{{ source.sourceFiles.join('、') }}</p><ul><li v-for="note in source.notes" :key="note">{{ note }}</li></ul></article></details></section></template>
<style scoped>.data-source-notes{margin-top:24px;padding:22px;border:1px solid #283449;border-radius:9px;color:#a9b7ca;font-size:14px;line-height:1.9;overflow-wrap:anywhere}.data-source-notes h2{font-size:16px;color:#edf2fa;margin-bottom:10px}.data-source-notes h3{font-size:14px;color:#d1def0;margin-top:16px}.data-source-notes summary{cursor:pointer;margin-top:10px;color:#80baff}.data-source-notes ul{padding-left:20px;margin-top:8px}</style>
