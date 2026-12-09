# 광주 무드리 라이온스클럽 (kmudeuri.jeakyung.com)

- 구조: Cloudflare Worker(worker.js) + D1(mdr-db) + R2(mdr-files) + 정적 SPA(public/)
- 인증·회원·게시판: 재경 그룹웨어 방식(PBKDF2 세션, admin/member, 승인제)
- 배포: main 푸시 → GitHub Actions(마이그레이션 + wrangler deploy)
- 자료 이관: scripts/build-import.mjs (import/·data/ 는 개인정보라 저장소 제외)
- 사이트 제작: 비즈헬프 m.bizhelp.kr

## 관리 위치 (C:\Window_DEV\JEAKYUNG\mdr)
- 소스: 이 폴더 = GitHub playskang-svg/mdr (main 푸시 → 자동 배포)
- 사이트: https://kmudeuri.jeakyung.com  /  관리자: /admin (입장 비번 admin1111, 설정 탭에서 변경)
- Cloudflare: Worker mdr, D1 mdr-db, R2 mdr-files (재경 계정)
- 구글 캘린더: kwangjumdr@gmail.com 연동 (관리자 > 일정·구글캘린더)
- 이관 원본: import/ (옛 quv 글·회원·페이지), data/ (seed.sql, news.json, 이미지)
- 원본 영상·작업물: _src/video (git 제외)
- 이관 스크립트: scripts/build-import.mjs, scripts/build-missing.mjs
