# 광주 무드리 라이온스클럽 (kmudeuri.jeakyung.com)

- 구조: Cloudflare Worker(worker.js) + D1(mdr-db) + R2(mdr-files) + 정적 SPA(public/)
- 인증·회원·게시판: 재경 그룹웨어 방식(PBKDF2 세션, admin/member, 승인제)
- 배포: main 푸시 → GitHub Actions(마이그레이션 + wrangler deploy)
- 자료 이관: scripts/build-import.mjs (import/·data/ 는 개인정보라 저장소 제외)
- 사이트 제작: 비즈헬프 m.bizhelp.kr
