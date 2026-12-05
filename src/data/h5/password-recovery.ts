import type { Ports } from '../ports';
import { envelope, integer, object } from '../wire/core';
import { fail } from '../../shared/errors';
import { request } from './http';

async function post(action: '' | '/send-code', body: Record<string, string>) {
  const response = await request('/api/auth/v1/password-reset' + action, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  switch (object(response.body).code) {
    case 24010:
      throw fail('validation', '验证码错误或已失效，请核对或重新获取');
    case 10006:
      throw fail('validation', '新密码不能与当前密码相同，请更换后重试');
    case 24120:
      throw fail('rate-limited', '发送过于频繁，请稍后再试');
    case 24121:
      throw fail('rate-limited', '今日发送次数已达上限，请明天再试');
    case 24030:
    case 24031:
      throw fail('service-unavailable', '短信服务暂不可用，请稍后重试或联系管理员');
  }
  return envelope(response);
}

export const passwordRecovery: NonNullable<Ports['passwordRecovery']> = {
  async sendCode(phone) {
    return integer(object(await post('/send-code', { phone })).expiresInSeconds, 1);
  },
  async reset(phone, code, newPassword) {
    if ((await post('', { phone, code, newPassword })) !== null)
      throw fail('result-unknown', '未能确认重设结果');
  },
};
