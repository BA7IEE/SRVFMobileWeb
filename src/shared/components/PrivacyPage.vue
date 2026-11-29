<script setup lang="ts">
const live = __H5__;
const draft = __H5__
  ? { title: '', lines: [] as string[] }
  : {
      title: '当前为演示稿',
      lines: [
        '本版本仅供合成数据演练。请勿输入真实账号、密码、保单或上传真实个人资料。',
        '不连接真实业务服务，不发送短信、微信授权、保险审核、报名或考勤请求。',
        '会话仅存于本标签页的演示存储中。附件与敏感表单仅放内存，刷新后需重新选择。退出时清理本账号界面和临时内容。',
        '相机、定位仅在主动点击测试后申请。关闭或离开页面后释放资源。',
        '正式协议正文、版本、服务主体与真实凭证策略待下一阶段确认。',
      ],
    };
</script>
<template>
  <article class="page">
    <h1>隐私与使用说明</h1>
    <section v-if="live" class="panel">
      <h2>队员登录与设备权限</h2>
      <p>同源服务通过安全 Cookie 恢复登录。退出会撤销当前登录并清理页面资料。</p>
      <p>相机和定位按操作申请，离开页面后释放。请只提交办理报名或考勤所需信息。</p>
    </section>
    <section v-else class="panel">
      <h2>{{ draft.title }}</h2>
      <p v-for="line in draft.lines" :key="line">{{ line }}</p>
    </section>
  </article>
</template>
