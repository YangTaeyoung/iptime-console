/** 이 콘솔을 서빙하고 공유기로 요청을 넘기는 서버의 이름. 빌드할 때 VITE_CONSOLE_HOST 로 바꾼다. */
export const CONSOLE_HOST: string = import.meta.env.VITE_CONSOLE_HOST || '콘솔 서버'
