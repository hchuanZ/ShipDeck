<script setup lang="ts">
import { computed, onMounted, ref } from "vue";

type Status = "loading" | "ready" | "database-error" | "api-error";

const status = ref<Status>("loading");
const labels: Record<Status, { api: string; database: string }> = {
  loading: { api: "检查中", database: "等待检查" },
  ready: { api: "正常", database: "已连接" },
  "database-error": { api: "正常", database: "连接或迁移异常" },
  "api-error": { api: "暂不可用", database: "等待 API 响应" },
};
const current = computed(() => labels[status.value]);

async function checkStatus(): Promise<void> {
  status.value = "loading";
  try {
    const response = await fetch("/api/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const health: { status?: string; database?: string } = await response.json();

    if (response.ok && health.status === "ok" && health.database === "ready") {
      status.value = "ready";
    } else if (response.status === 503 && health.database === "unavailable") {
      status.value = "database-error";
    } else {
      status.value = "api-error";
    }
  } catch {
    status.value = "api-error";
  }
}

onMounted(checkStatus);
</script>

<template>
  <main class="shell">
    <header class="intro">
      <div class="wordmark" aria-hidden="true">SD</div>
      <h1>ShipDeck <span>交付台</span></h1>
      <p>一站式 CI/CD 平台</p>
    </header>

    <section aria-labelledby="status-heading" class="status-panel">
      <div class="panel-header">
        <h2 id="status-heading">服务状态</h2>
        <button type="button" :disabled="status === 'loading'" @click="checkStatus">
          重新检查
        </button>
      </div>
      <dl class="status-list" aria-live="polite" :data-status="status">
        <div class="status-row">
          <dt>API</dt>
          <dd>{{ current.api }}</dd>
        </div>
        <div class="status-row">
          <dt>PostgreSQL</dt>
          <dd>{{ current.database }}</dd>
        </div>
      </dl>
    </section>
  </main>
</template>
