# 코파일럿 클럽 Channel Library

Microsoft 365, Copilot, Power Platform 관련 유튜브 채널과 영상을 탐색하는 라이브러리입니다.

- 서비스: https://kyungso7.github.io/ignite-2026-learning-hub/channels/
- 배포 폴더: 저장소의 `channels/`
- 소스: 저장소의 `channel-library/`
- Supabase 프로젝트: `qghntdtpalrbcvdixcvk` (기존 Ignite 프로젝트)

## 제공 기능

채널과 영상 검색, 8개 제품 주제, 언어·공식/커뮤니티·채널별 필터, 추천·이름·인기·최신 영상 정렬, 페이지 구분, YouTube 원본 링크와 내장 재생, 개인 북마크·시청 완료·메모, 이메일 OTP 로그인과 계정별 기록 동기화를 제공합니다. 비로그인 기록은 현재 브라우저에 저장하며, 로그인 뒤 명시적으로 가져올 수 있습니다.

2026-12-12에 사용자의 Chrome 구독 화면에서 721개 채널을 추출하고 공개 소개를 기준으로 411개 관련 채널을 분류했습니다. 11,557개 영상은 각 채널의 공개 영상 탭에 표시된 최근 최대 30개 영상의 스냅샷입니다. 3개 채널은 영상 탭을 수집하지 못했으며 수집 보고서에 기록했습니다. 자동 분류 특성상 일부 채널·영상에는 관련 없는 콘텐츠가 포함됩니다. 언어 분류는 채널 소개와 영상 제목 기준입니다.

영상 날짜는 공개 화면의 상대 날짜에서 추정한 경우 `published_at_estimated: true`로 표시합니다. 정확한 업로드 시각은 공식 YouTube Data API로 갱신할 수 있습니다. 동영상 전체 이력 수집과 실시간 검색, 정기 자동 갱신은 현재 활성화하지 않았습니다.

전체 구독 원본과 브라우저 저장 MHTML은 로컬에만 보관합니다. 공개 저장소에는 선택한 채널의 공개 정보와 공개 영상 메타데이터만 게시합니다.

## 실행과 검증

Node.js 22 이상을 사용합니다.

```sh
cd channel-library
npm ci
# GitHub 체크아웃에서는 먼저 공개 스냅샷을 작업 데이터로 복원
node scripts/restore-snapshot.cjs
npm run build
npm run dev
```

로컬 URL은 `http://127.0.0.1:4173`입니다. 실행 중 서버는 Ctrl+C로 종료합니다.

```sh
npm test
npm run test:browser
```

단위 테스트는 데이터 관계, 복합 검색과 PostgreSQL RLS의 다른 계정 조회·변조 차단을 확인합니다. Chrome 테스트는 빌드 파일을 요청 라우팅으로 직접 제공해 검색, 필터, 저장 지속, 상세 화면, 메모, 완료, 재생기 정리, 모바일 가로 넘침을 검증합니다. `TEST_URL`을 설정하면 배포된 사이트에 동일한 검증을 실행할 수 있습니다. Chrome이 설치되어 있어야 합니다.

## 저장 구조

`ms_library_channels`와 `ms_library_videos`는 공개 카탈로그입니다. `data` JSONB에 공개 스냅샷과 동일한 메타데이터를 저장합니다. 브라우저는 빠른 탐색을 위해 GitHub Pages의 스냅샷을 사용합니다. 개인 기록은 `ms_library_state`의 `(user_id, item_key)`에 저장하며 RLS로 해당 계정만 조회·수정할 수 있습니다. 공개 API 키로 카탈로그를 수정할 수 없습니다.

`config.public.json`에는 프로젝트 URL과 publishable 키만 들어갑니다. 서비스 역할 키와 YouTube API 키는 환경 변수로만 제공합니다. 기존 Ignite 데이터는 별도 테이블에 있습니다. 이 앱은 자체 로그인 저장소를 사용합니다.

스키마는 `supabase/migrations/20261212_channel_library.sql`에 있습니다. 기존 프로젝트의 이메일 OTP/SMTP 설정을 사용하므로 코드 메일 제목에는 기존 허브 이름이 표시될 수 있습니다. 새로 구성할 때 이메일 템플릿에는 `{{ .Token }}`을 넣습니다.

## 영상 갱신

API 키 없이 공개 영상 탭의 최근 목록을 재수집하려면 아래 명령을 실행합니다. 전체 채널을 재수집하며 실패한 채널의 기존 영상은 보존합니다.

```sh
node scripts/collect-public-videos.mjs
node scripts/finalize-data.mjs
npm run build
```

`finalize-data.mjs`는 원래의 `data/subscriptions.json`이 로컬에 있을 때 구독자 수를 보완합니다. 원본이 없는 체크아웃에서는 기존 공개 채널 정보를 보존합니다.

공식 API로 정확한 날짜·영상 길이·조회수를 갱신하고 Supabase에 함께 저장하려면 환경 변수 `YOUTUBE_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`를 설정하고 다음을 실행합니다. 비밀 값은 커밋하지 않습니다.

```sh
npm run sync
npm run build
```

`FULL_SYNC=1`이면 채널별 업로드 재생목록의 모든 페이지를 순회합니다. API 할당량을 사용할 수 있으므로 기본값은 최근 50개입니다. 동기화가 끝난 뒤 `dist/`의 파일을 저장소 `channels/`에 반영하면 기존 GitHub Pages 게시 흐름으로 배포됩니다.

구현에 사용한 공식 문서: [YouTube 업로드 재생목록](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems), [Supabase 이메일 OTP](https://supabase.com/docs/reference/javascript/auth-signinwithotp), [코드 검증](https://supabase.com/docs/reference/javascript/auth-verifyotp).
