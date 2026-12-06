/** syslog/show 는 {count} 로 최근 N건, {count, before: id} 로 그 id 이전 N건을 준다 */
export const RECENT_LOG_PARAMS = { count: 40 }

export function logPageParams(count: number, before?: number) {
  return before === undefined ? { count } : { count, before }
}
