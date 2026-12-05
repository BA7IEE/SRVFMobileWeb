export function registrationWindowMessage(
  deadline: string | null | undefined,
  endAt: string,
  now = Date.now(),
) {
  if (deadline && now > Date.parse(deadline)) return '活动报名已截止。';
  if (now > Date.parse(endAt)) return '活动已结束。';
}
