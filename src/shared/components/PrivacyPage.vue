<script setup lang="ts">
const mock = __MOCK__;
</script>
<template>
  <article class="page">
    <h1>隐私与使用说明</h1>
    <section v-if="!mock" class="panel">
      <h2>暂无法查看隐私政策</h2>
      <p>如需了解个人信息的使用方式或咨询隐私问题，请联系队伍负责人。</p>
    </section>
    <section v-else class="panel">
      <h2>当前为演示稿</h2>
      <p>本版本仅供合成数据演练。请勿输入真实账号、密码、保单或上传真实个人资料。</p>
      <p>不连接真实业务服务，不发送短信、微信授权、保险审核、报名或考勤请求。</p>
      <p>
        会话仅存于本标签页的演示存储中。附件与敏感表单仅放内存，刷新后需重新选择。退出时清理本账号界面和临时内容。
      </p>
      <p>相机、定位仅在主动点击测试后申请。关闭或离开页面后释放资源。</p>
      <p>正式协议正文、版本、服务主体与真实凭证策略待下一阶段确认。</p>
    </section>
  </article>
</template>
