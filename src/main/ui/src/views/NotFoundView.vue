<script setup lang="ts">
import { ElResult } from 'element-plus'
</script>
<template>
  <ElResult icon="info" title="页面不存在" sub-title="请检查地址，或返回市场复盘。">
    <template #extra><RouterLink to="/">返回首页</RouterLink></template>
  </ElResult>
</template>
