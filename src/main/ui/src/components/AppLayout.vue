<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { appConfig } from '@/config'
import AppIcon from './AppIcon.vue'
import brandMark from '../assets/pitchroom-icon.png'
const route = useRoute()
const collapsed = ref(false), mobileOpen = ref(false)
const closeButton = ref<HTMLButtonElement>(), menuButton = ref<HTMLButtonElement>()
let breakpoint: MediaQueryList | undefined
const resetMobile = () => { if (!breakpoint?.matches) mobileOpen.value = false }
onMounted(() => { breakpoint = window.matchMedia('(max-width: 800px)'); breakpoint.addEventListener('change', resetMobile) })
onBeforeUnmount(() => { breakpoint?.removeEventListener('change', resetMobile) })
watch(mobileOpen, async open => { await nextTick(); (open ? closeButton.value : menuButton.value)?.focus() })
const links = [
  { to: '/betting', name: 'betting', label: '比赛竞猜', icon: 'pitch', number: '00' },
  { to: '/matches/2277873', name: 'match-review', label: '市场复盘', icon: 'review', number: '01' },
  { to: '/analytics', name: 'analytics', label: '市场分析', icon: 'analytics', number: '02' },
  { to: '/team-stats', name: 'team-stats', label: '技术统计', icon: 'teams', number: '03' },
  { to: '/events', name: 'events', label: '事件分析', icon: 'events', number: '04' },
  { to: '/quality', name: 'quality', label: '数据质量', icon: 'quality', number: '05' },
]
watch(() => route.fullPath, () => { mobileOpen.value = false })
</script>
<template>
  <div class="app-shell" :class="{ 'is-collapsed': collapsed, 'mobile-open': mobileOpen }" @keydown.esc="mobileOpen = false">
    <a class="skip-link" href="#main-content">跳到主要内容</a>
    <button v-if="mobileOpen" class="sidebar-scrim" aria-label="关闭导航遮罩" @click="mobileOpen = false" />
    <aside id="app-sidebar" class="sidebar" aria-label="应用导航">
      <RouterLink class="brand" to="/" aria-label="PitchRoom 首页"><img class="brand-mark" :src="brandMark" width="35" height="35" alt=""><span class="brand-copy">PitchRoom<small>足球数据工作台</small></span></RouterLink>
      <button ref="closeButton" class="icon-button mobile-close" aria-label="关闭导航" @click="mobileOpen = false"><AppIcon name="close" /></button>
      <div class="nav-section-label">分析工作台</div>
      <nav class="main-nav" aria-label="主导航"><RouterLink v-for="link in links" :key="link.name" :to="link.to" :class="{ 'is-active': route.name === link.name }" :aria-current="route.name === link.name ? 'page' : undefined" :title="link.label" @click="mobileOpen = false"><AppIcon :name="link.icon" /><span class="nav-text">{{ link.label }}</span><span class="nav-number">{{ link.number }}</span></RouterLink></nav>
      <div class="sidebar-bottom"><div class="scope-note"><span class="status-dot" /><strong>从数据读懂比赛</strong><p>赔率、技术统计与事件分析<br />各有来源，各自呈现。</p></div><button class="collapse-button" :aria-label="collapsed ? '展开侧边栏' : '收起侧边栏'" :aria-expanded="!collapsed" @click="collapsed = !collapsed"><AppIcon name="collapse" :size="18" /><span>收起侧边栏</span></button></div>
    </aside>
    <div class="workspace" :inert="mobileOpen || undefined"><header class="topbar"><div class="breadcrumb"><button ref="menuButton" class="icon-button mobile-menu" aria-label="打开导航" :aria-expanded="mobileOpen" aria-controls="app-sidebar" @click="mobileOpen = !mobileOpen"><AppIcon name="menu" /></button><span>工作台</span><span class="breadcrumb-divider">/</span><strong>{{ route.meta.title || '赛事数据分析' }}</strong></div><span class="mode-badge"><span class="status-dot" />{{ appConfig.dataMode === 'mock' ? '本地真实样例' : '接口模式' }}</span></header><main id="main-content" tabindex="-1"><slot /></main><footer class="app-footer"><span>PitchRoom · 让每场比赛都有迹可循</span><span>课程项目 / 数据分析工作台</span></footer></div>
  </div>
</template>
