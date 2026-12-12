<script setup lang="ts">
const counts = [4, 0, 6, 9];
</script>
<template>
  <aside class="workspace-assets" aria-label="Assets">
    <header><span>Assets</span><button type="button" disabled aria-label="Expand assets">⤢</button><i /><button type="button" disabled aria-label="Collapse assets">⇤</button></header>
    <div class="asset-filters">
      <button class="selected" type="button" disabled aria-label="Models"><svg viewBox="0 0 24 24"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9Zm-8 4.5 8 5 8-5m-8 5V21" /></svg></button>
      <button type="button" disabled aria-label="Images"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3" /><path d="m3 17 6-7 4 4 3-3 5 6" /><circle cx="16" cy="7" r="1" /></svg></button>
      <button type="button" disabled aria-label="Filter assets"><svg viewBox="0 0 24 24"><path d="m3 4 9 10v6l3-2v-4l6-10Z" /></svg></button>
      <button type="button" disabled aria-label="Upload asset"><svg viewBox="0 0 24 24"><path d="M12 17V3m-5 5 5-5 5 5M4 17v4h16v-4" /></svg></button>
    </div>
    <div class="asset-search"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="7" /><path d="m16 16 5 5" /></svg><span>Search ...</span></div>
    <div class="asset-view-options"><button disabled type="button" aria-label="Asset list">☷</button><i /><button disabled type="button" aria-label="Folders"><svg viewBox="0 0 24 24"><path d="M3 6h7l2 3h9v12H3Z" /></svg></button><button disabled type="button" aria-label="Asset grid"><svg viewBox="0 0 24 24"><path d="M3 3h7v7H3Zm11 0h7v7h-7ZM3 14h7v7H3Zm11 0h7v7h-7Z" /></svg></button></div>
    <div class="asset-card-list">
      <article v-for="(count, index) in counts" :key="index" class="asset-card">
        <div class="asset-thumbnail"><img src="/samples/cartoon-chicken-reference.png" alt="Cartoon chicken asset" loading="lazy"></div>
        <footer v-if="count"><div class="asset-stack"><img v-for="i in 3" :key="i" src="/samples/cartoon-chicken-reference.png" alt=""></div><span>{{ count }}</span><span>⌄</span></footer>
      </article>
    </div>
  </aside>
</template>
<style scoped>
.workspace-assets{min-width:0;min-height:0;border-radius:20px;overflow:hidden;background:#1d1e22;display:flex;flex-direction:column}.workspace-assets header{height:38px;flex:none;padding:0 12px;display:flex;align-items:center;gap:8px;border-bottom:1px solid #111216;font-size:12px}.workspace-assets header>span{flex:1}.workspace-assets button{padding:0;display:grid;place-items:center;opacity:1;cursor:default;color:#929397}.workspace-assets header button{font-size:17px}.workspace-assets i{width:1px;height:12px;background:#ffffff15}.asset-filters{display:flex;gap:7px;padding:12px}.asset-filters button{width:26px;height:28px;border-radius:50%;background:#232428;color:#eee}.asset-filters .selected{background:#eee;color:#17181b}.workspace-assets svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}.asset-search{margin:0 12px 12px;padding:7px 10px;display:flex;align-items:center;gap:6px;border-radius:22px;background:#232428;color:#5e6066;font-size:12px}.asset-search svg{color:#c6c7cd;flex:none}.asset-view-options{display:flex;align-items:center;gap:8px;padding:0 15px 12px}.asset-view-options button:first-child{color:#ddd;font-size:19px}.asset-view-options button:last-child{margin-left:auto}.asset-card-list{padding:0 12px 12px;overflow:auto;scrollbar-width:none;display:flex;flex-direction:column;gap:12px;min-height:0}.asset-card{border-radius:16px;padding:12px;background:#232428;flex:none}.asset-thumbnail{border-radius:12px;overflow:hidden;aspect-ratio:1;background:radial-gradient(ellipse at center,#383a40,#141518)}.asset-thumbnail img{width:100%;height:100%;object-fit:contain;mix-blend-mode:screen}.asset-card footer{display:flex;align-items:center;gap:8px;padding-top:12px;color:#888;font-size:11px}.asset-stack{display:flex;flex:1;padding-left:4px}.asset-stack img{width:17px;height:19px;object-fit:cover;border:1px solid #555;border-radius:4px;margin-left:-4px}
</style>
