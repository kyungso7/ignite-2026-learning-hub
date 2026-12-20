# 코파일럿 클럽 Channel Library

Microsoft 365, Copilot, Power Platform 관련 유튜브 채널과 영상을 탐색하는 라이브러리입니다.

- 서비스: https://kyungso7.github.io/copilot-channel-library/
- 공개 화면: `kyungso7/copilot-channel-library`의 GitHub Pages
- 배포 원본과 자동 수집 데이터: `kyungso7/ignite-2026-learning-hub`의 `channel-library/` 및 `channels/`
- 소스: 저장소의 `channel-library/`
- Supabase 프로젝트: `qghntdtpalrbcvdixcvk` (기존 Ignite 프로젝트)

## 제공 기능

채널과 영상 검색, 8개 제품 주제, 언어·공식/커뮤니티·채널별 필터, 추천·이름·인기·최신 영상 정렬, 페이지 구분, YouTube 원본 링크와 내장 재생, 개인 북마크·시청 완료·메모, 이메일 OTP 로그인과 계정별 기록 동기화를 제공합니다. 즐겨찾기는 이메일 인증을 완료한 로그인 사용자만 저장할 수 있습니다. 비로그인 상태의 시청 완료·메모는 현재 브라우저에 저장하며, 인증 로그인 뒤 명시적으로 가져올 수 있습니다.

2026-12-12에 사용자의 Chrome 구독 화면에서 721개 채널을 추출하고 공개 소개를 기준으로 411개 관련 채널을 분류했습니다. 11,557개 영상은 각 채널의 공개 영상 탭에 표시된 최근 최대 30개 영상의 스냅샷입니다. 3개 채널은 영상 탭을 수집하지 못했으며 수집 보고서에 기록했습니다. 자동 분류 특성상 일부 채널·영상에는 관련 없는 콘텐츠가 포함됩니다. 언어 분류는 채널 소개와 영상 제목 기준입니다.

초기 수집의 상대 날짜는 추정값일 수 있으며, 현재는 공식 YouTube Data API의 게시일·조회수·좋아요를 매일 확인합니다. 매일 한국시간03:00 자동 갱신이 활성화되어 있습니다. 검색은 수집된 라이브러리 안에서 수행하며, 채널의 전체 과거 업로드를 모두 수집하지는 않습니다.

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

`ms_library_channels`와 `ms_library_videos`에 카탈로그를 저장합니다. 브라우저는 GitHub Pages의 경량 목록 캐시와 `ms_library_catalog_manifest` / `ms_library_catalog_delta`를 함께 사용합니다. 전체 영상 설명은 전송하지 않고 상세 화면을 열 때 `ms_library_video_detail`로 한 건만 조회합니다. 삭제된 채널과 숨긴 영상은 RLS에서 제외하며, 연결 실패 시 과거 스냅샷으로 돌아가지 않습니다. GitHub Pages의 정적 스냅샷은 원본 복원·수집용으로 보관합니다. 개인 기록은 `ms_library_state`의 `(user_id, item_key)`에 저장하며 RLS로 해당 계정만 조회·수정할 수 있습니다. 공개 API 키로 카탈로그를 수정할 수 없습니다.

`config.public.json`에는 프로젝트 URL과 publishable 키만 들어갑니다. 서비스 역할 키와 YouTube API 키는 환경 변수로만 제공합니다. 기존 Ignite 데이터는 별도 테이블에 있습니다. 이 앱은 자체 로그인 저장소를 사용합니다.

스키마는 `supabase/migrations/20261212_channel_library.sql`에 있습니다. 기존 프로젝트의 이메일 OTP/SMTP 설정을 사용하므로 코드 메일 제목에는 기존 허브 이름이 표시될 수 있습니다. 새로 구성할 때 이메일 템플릿에는 `{{ .Token }}`을 넣습니다.

## 관리자 화면

관리자 주소: https://kyungso7.github.io/copilot-channel-library/#admin

`kyoungsoo@futureworkers.club`을 인증한 기본 관리자로 지정했습니다. 해당 이메일로 로그인하면 상단 **관리자** 메뉴가 표시됩니다.

- **채널 관리:** 등록 채널 검색, 채널 추가, 표시·숨김, 삭제 및 삭제된 채널 복구. 표시 중인 채널에는 **숨김**, 숨긴 채널에는 **표시** 버튼이 삭제 버튼 옆에 나타납니다. 상태 필터에서 표시 중·숨김·삭제된 채널을 구분할 수 있습니다. 채널을 숨기면 해당 채널과 영상이 일반 목록에서 제외되며, 다시 표시할 때 개별 영상의 기존 공개 설정을 유지합니다. 숨긴 채널을 삭제한 뒤 복구해도 숨김 상태를 유지합니다. 추가 시 `@핸들` 또는 해당 YouTube 주소와 채널명·주제를 입력합니다. 새 채널은 즉시 채널 파인더에 표시되며 영상은 다음 수집부터 등록됩니다.
- **영상 관리:** 전체 영상 검색, 공개·숨김 상태별 목록, 개별 영상 보이기·숨기기. 채널 삭제 시 그 채널의 영상도 공개 목록에서 제외됩니다. 복구 시 기존 개별 공개 설정이 유지됩니다.
- **회원·관리자:** 동일 Supabase 프로젝트의 가입 이메일 목록에서 이메일 인증을 마친 회원을 관리자로 지정·해제합니다. 기본 관리자는 해제할 수 없습니다.

권한 데이터와 변경 기록은 비공개 스키마 `ms_library_private`에 저장합니다. 사용자 본인이 수정 가능한 메타데이터는 권한 판정에 사용하지 않습니다. 모든 관리자 API는 호출 시점마다 확인된 이메일과 현재 권한을 검사하므로 권한을 해제하면 기존 로그인 세션에서도 관리자 작업이 차단됩니다. 공개 API는 invoker 권한을 유지하며, 승격이 필요한 내부 함수는 비공개 스키마에 두고 관리자 검사를 거칩니다. 관리자 화면의 변경은 GitHub 재배포 없이 Supabase에 적용됩니다.

관리자 기능 스키마는 `supabase/migrations/20261212052522_channel_library_admin.sql`입니다. 운영 검증은 `node scripts/check-admin-live.mjs`, 관리자 화면 검증은 `npm run test:admin`으로 실행합니다. 브라우저 테스트는 별도의 로컬 PostgreSQL 테스트 데이터와 테스트 로그인 상태를 사용하며 실제 이메일을 발송하거나 운영 계정 권한을 바꾸지 않습니다.

채널 표시·숨김 추가 스키마는 `supabase/migrations/20261212055100_channel_visibility.sql`입니다. 채널 공개 상태는 `ms_library_channels.is_visible`에 저장하며 관리자 전용 API에서만 바꿀 수 있습니다. 공개 카탈로그와 직접 테이블 조회 모두 RLS로 숨긴 채널과 해당 영상을 제외합니다.

## 쇼츠 라이브러리와 채널 신청

쇼츠 메뉴는 `#shorts`, 신청 페이지는 `#requests`, 관리자 신청 검토는 `#admin?tab=requests`입니다. 쇼츠는 YouTube 채널의 **Shorts 탭**에서 확인된 영상으로 분류하며 길이나 제목만으로 추정하지 않습니다. 최초 수집은 411개 등록 채널을 확인해 311개 채널의 최근 쇼츠 6,379개를 확보했습니다(채널별 최대 30개). 쇼츠가 없는 채널은 제외됩니다. 관리자 **쇼츠 관리**에서 검색 및 개별 보이기·숨기기를 처리합니다. 부모 채널의 숨김·삭제 정책과 개별 영상 설정 보존은 롱폼과 동일합니다.

```sh
node scripts/collect-public-shorts.mjs
npm run build
npm run test:requests
```

수집기는 실패한 채널의 기존 데이터를 보존하고 채널 ID 주소로 재시도합니다. `data/shorts-collection-report.json`에서 수집 결과를 확인합니다. 수집은 위 명령으로 실행하는 스냅샷 방식이며 자동 주기 수집은 설정하지 않았습니다. 빌드한 `channels/data/shorts-*.json`과 `channels/catalog.json`을 GitHub에 보관하며, 로컬 데이터는 `node scripts/restore-snapshot.cjs`로 복원합니다. 운영 Supabase 반영용 `node scripts/shorts-upload.cjs 0`은 500건씩 SQL을 출력하며 서비스 권한으로 실행해야 합니다. 공개·숨김 설정은 갱신하지 않습니다. 다음 배치는 500, 1000 순입니다.

신청자는 기존 이메일 OTP로 인증하고 로그인해야 합니다. 서버는 실제 `auth.users.email_confirmed_at`과 신청자 ID를 검사하고 이메일을 서버에서 가져옵니다. 채널 운영·관리 권한을 확인하는 체크와 신청 사유가 필수이며 이메일 인증만으로 채널 소유권이 입증되지는 않습니다. 모든 신청자의 동일 정규화 핸들에 대해 신청일 기준 **한국 시간의 달력 1개월**을 적용합니다. 핸들의 대소문자·Unicode NFC와 URL 탭/쿼리 표기 차이를 정리하며, 검토 중에는 기간이 지나도 중복 신청을 받지 않습니다. 신청자는 본인 내역만 볼 수 있습니다.

승인 시 추가·삭제·숨김 변경과 처리 결과·메일 발송 대기를 한 트랜잭션으로 저장합니다. 삭제됐던 채널의 추가 승인은 기존 채널을 복구하고 표시하며 개별 영상 설정은 유지합니다. 반려 사유는 필수이고 신청자 결과 메일과 내역에 그대로 포함됩니다. 신청 접수 알림은 기본 관리자 `kyoungsoo@futureworkers.club`, 결과 메일은 인증된 신청 이메일로 보냅니다. 관리자는 처리 완료된 신청의 **결과 메일 다시 보내기**를 사용할 수 있습니다.

메일 발송은 비공개 outbox → 매분 Cron → `channel-request-mail` Edge Function → 기존 Resend 설정을 사용합니다. 비밀은 Vault와 서버 환경에만 저장합니다. Edge Function은 전용 비밀 헤더와 서비스 전용 RPC로 인증합니다. 임대·최대 8회 재시도·23시간 제한과 Resend idempotency 키로 중복 발송을 억제합니다. 화면의 ‘발송 완료’는 메일 서비스의 접수 완료이며 수신함 도착을 의미하지 않습니다. 발송 실패 시 처리 결과는 보존되고 관리자가 재발송할 수 있습니다.

신규 스키마는 `channel_requests`, `channel_request_mail_worker`, `shorts_library` 마이그레이션에 있습니다. `npm test`는 권한·개인 내역 격리·한 달 제한·승인 원자성·반려 내용·메일 임대/재시도·쇼츠 분리 관리를 확인하며, `npm run test:requests`는 실제 Chrome의 신청·처리·재신청 차단·쇼츠 재생·숨김·모바일·로그아웃 후 개인정보 제거를 검증합니다.

메일 처리 참고: [Supabase 이메일](https://supabase.com/docs/guides/functions/examples/send-emails), [Edge Function 스케줄](https://supabase.com/docs/guides/functions/schedule-functions), [Resend 중복 방지](https://resend.com/docs/dashboard/emails/idempotency-keys).

## 롱폼 영상 갱신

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

서비스 역할 키가 있는 공식 API 동기화는 현재 Supabase에 등록된 활성 채널을 읽으므로 관리자가 추가한 채널도 수집 대상에 포함됩니다. 갱신 시 기존 채널 삭제·영상 공개 설정을 유지합니다. 데이터 동기화 결과는 공개 API에 바로 반영되며, 화면 코드 변경 시에만 GitHub Pages 재배포가 필요합니다.

구현에 사용한 공식 문서: [YouTube 업로드 재생목록](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems), [Supabase 이메일 OTP](https://supabase.com/docs/reference/javascript/auth-signinwithotp), [코드 검증](https://supabase.com/docs/reference/javascript/auth-verifyotp).

## 매일 03:00(KST) 자동 갱신 및 비용 제어

[일일 작업](https://github.com/kyungso7/ignite-2026-learning-hub/actions/workflows/channel-library-daily.yml)은 UTC 18:00(한국시간 다음날 03:00)에 실행됩니다. 공개 저장소의 표준 Ubuntu runner를 사용하며 PC 실행 상태와 관계없이 동작합니다. GitHub 혼잡으로 예약 실행이 늦어질 수 있습니다. Actions의 Run workflow로 수동 실행할 수 있습니다. 실제 예약은 GitHub에 있으며 Codex/LLM 주기 작업을 호출하지 않습니다.

RSS를 조건부 조회(ETag)하고 새 업로드가 있는 채널은 **롱폼과 쇼츠 탭을 모두** 확인합니다. RSS 장애 또는 빈 공통 피드가 반환되면 공개 영상·쇼츠 탭으로 전환하며 채널 ID와 원래 핸들 주소를 재시도합니다. 초기/변경 채널은 탭별 최근 최대 30개를 기존 기록에 병합합니다. RSS의 최근 업로드 범위와 탭의 최근 30개를 넘는 과거 이력은 보장하지 않습니다. 실패 채널의 기존 기록, 숨김·삭제 상태, 개인 학습 기록을 유지합니다.

채널·롱폼·쇼츠 목록은 RSS/공개 탭을 사용하여 YouTube Data API 할당량을 소비하지 않습니다. 설명 해시태그 전체 수집은 아래의 videos.list 배치 경로를 권장하며 GitHub YOUTUBE_API_KEY 비밀값이 필요합니다. search.list는 사용하지 않습니다. GitHub Actions OIDC 서명을 Edge Function에서 검증하고 저장소 ID·소유자 ID·main 브랜치·워크플로·audience·만료를 고정합니다. Supabase 서비스 키를 GitHub Secrets나 브라우저로 복사하지 않습니다. 수집은 최대 2,000채널·6,000 HTTP 요청·25분으로 제한하고, 전체 실패 또는 실패율이 높으면 이전 게시본을 유지합니다.

새 캐시는 공개 영상의 ID·제목·썸네일·분류·게시일 등 카드 필드만 담습니다. 설명과 반복되는 채널 정보는 제외합니다. GitHub Pages의 CDN/브라우저 캐시에서 목록을 받고 Supabase에서는 작은 공개 상태와 변경분만 조회합니다. 공개 상태 조회에 실패하면 과거 공개 캐시로 되돌아가지 않습니다. 관리자의 숨김·복구·새 채널 등록은 일일 배포를 기다리지 않고 반영됩니다.

로고·배너는 채널 페이지의 실제 YouTube CDN URL(yt3.googleusercontent.com / yt3.ggpht.com)만 기록합니다. 이미지 파일은 복사하지 않습니다. 영상 썸네일도 i.ytimg.com을 직접 참조하며 Supabase Storage를 사용하지 않습니다. 로고 로딩 실패 시 이니셜, 배너 부재·실패 시 기존 배경을 표시합니다.

작업 결과는 channels/sync-report.json, 조건부 수집 상태는 channels/sync-state.json, 경량 공개 캐시는 channels/catalog-cache.json 및 channels/cache/cards-*.json에 보관합니다. 자동 커밋 후 Pages Build API를 명시적으로 호출해 GITHUB_TOKEN 커밋도 게시되게 합니다.

영상 상세는 클릭 즉시 YouTube 재생기를 로딩하고 한국어 자막을 우선 요청합니다. 하단에는 설정 → 자막 → 한국어/자동 번역과 설정 → 오디오 트랙 → 한국어를 안내합니다. 오디오 트랙과 자막은 영상별 제공 여부에 따르며 브라우저 정책에 따라 자동 재생이 제한될 수 있습니다.

공식 참고: [GitHub Actions 무료 범위](https://docs.github.com/en/actions/concepts/billing-and-usage), [예약 시간과 지연](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule), [YouTube 피드](https://developers.google.com/youtube/data/guides/push_notifications), [재생기 파라미터](https://developers.google.com/youtube/player_parameters), [한국어 자막](https://support.google.com/youtube/answer/100078?hl=ko), [오디오 트랙](https://support.google.com/youtube/answer/13339776?hl=ko).

## 한국어 번역 제목과 한영 검색

원제목은 data.title / title_original에 보존하고, 번역은 data.title_ko / title_ko에 저장합니다. title_original과 title_ko 컬럼은 JSON 데이터와 자동으로 일치하는 저장 생성 컬럼입니다. 채널 분류와 관계없이 영어 제목을 최초 번역하고 일일 수집 시 새 제목과 변경된 제목만 번역합니다. 원제목이 바뀌면 이전 번역을 제거하고 다시 번역하며, 저장 시에도 원제목 일치를 검사합니다. 목록·쇼츠·상세·관리자에는 한국어 제목 (원제목)을 표시합니다. 검색은 두 제목을 함께 인덱싱하고 제품명 한영 별칭·대소문자·Unicode·띄어쓰기를 정리합니다. 검색할 때 별도의 번역 API를 호출하지 않습니다.

무료 공개 번역 경로 translate.googleapis.com을 사용하며 공개 영상 제목만 전송합니다. 이는 보장된 유료 Cloud Translation API가 아니므로 사용 제한이나 응답 변경이 있을 수 있습니다. 20개 이하·URL 길이 제한·요청 간 간격·재시도·실행당 최대 1,500요청으로 제한합니다. 실패 시 원제목을 보존하고 다음 작업에서 미번역 제목을 다시 시도합니다. 번역 결과 개수가 맞지 않으면 저장하지 않습니다. 유료 API, 결제 계정, 모델 API 키를 추가하지 않습니다. 번역은 기계 번역이므로 기술 용어에 오역이 있을 수 있습니다.

## 카드에서 바로 관리

인증된 관리자에게만 채널 파인더·영상·쇼츠 카드에 숨김·삭제 버튼이 표시됩니다. 확인 창을 거쳐 처리하며 일반 방문자와 회원에게는 버튼이 나오지 않습니다. 영상 삭제는 deleted_at으로 처리하고 관리자 영상/쇼츠 관리의 ‘삭제된 영상’ 필터에서 복구할 수 있습니다. 복구 시 기존 표시·숨김 설정을 유지합니다. 매일 수집·번역은 삭제/숨김을 되돌리지 않습니다. 카탈로그 캐시도 작은 상태 조회를 통해 즉시 제외합니다.

### 제목 언어 보존
- 한국어 채널은 `hl=ko`와 한국어 Accept-Language, 영어/기타 채널은 영어 설정으로 조회합니다.
- 페이지 제목을 RSS 제목보다 우선하고 기존 한국어 원제목을 영어 현지화 제목으로 덮어쓰지 않습니다. DB 저장 함수에도 동일한 보호를 적용합니다.
- 이전 영어 설정으로 잘못 저장된 한국어 채널의 오래된 영상은 YouTube oEmbed 한국어 원제목으로 복구합니다. 공개 캐시의 기존 영상도 한 번 확인하며 실패 시 다음 갱신에서 재시도합니다.
- 번역 대상은 채널 분류 대신 영상 제목으로 판단합니다. 한국어 제목은 그대로, 영어 제목은 한국어 번역과 원제목을 함께 표시합니다. 일일 03:00 KST 작업에도 같은 규칙이 적용됩니다.
- 카드 제목의 두 줄 생략을 제거하여 한국어 번역과 괄호 속 원제목을 모두 표시합니다.

### 설명 해시태그 검색
- 롱폼·쇼츠 설명 전문에서 Unicode 해시태그를 모두 추출합니다. 공식 videos.list는 최대 50개 ID당 1요청이며 설명 필드만 받습니다. URL의 #fragment는 제외하고 대소문자 중복을 제거합니다.
- 설명은 상세 열기 때만 조회하고 공개 카드에는 hashtags만 포함합니다. `#태그`와 `태그` 모두 검색할 수 있고 카드/상세의 태그를 누르면 검색합니다.
- 매일 03:00 작업은 목록/번역 갱신 → 4개 분할 설명 보충 → 공개 캐시 배포 순서입니다. 신규·제목 변경 영상 우선, 기존 설명은 30일 주기로 확인합니다. 최초 보충과 시간 제한으로 미처리된 항목은 다음 실행에서 이어집니다.
- 초기 누락 설명도 전체 보충하며 태그 없는 영상은 빈 배열로 저장합니다. 비공개·삭제·조회 실패 영상은 기존 설명/태그를 유지하고 24시간 후 재시도합니다.
- 표준 공개 GitHub runner에서 실행하며 search.list, 유료 번역·수집 API, 이미지 Storage 복사는 사용하지 않습니다. 공식 설명 수집은 shard당 최대 200요청(4개 shard 합계 최대 800 units)으로 제한합니다. API 키가 없으면 공개 페이지 JSON을 1초 간격·shard당 최대 100개까지만 확인하고 HTTP 429에서 중단합니다. 영상/음성 파일은 내려받지 않습니다.
- 새 메타데이터 저장은 기존 제목·번역·관리자 표시/삭제 상태를 변경하지 않습니다. 전체 설명을 채널 목록의 짧은 설명으로 덮어쓰지 않습니다.

YouTube API 설정: [발급·GitHub 비밀값 등록 안내](YouTube-API-설정.md). 키가 등록되면 다음 예약/수동 실행에서 공식 배치 수집을 사용합니다. 키는 서버 작업에만 전달하며 공개 사이트·캐시에 넣지 않습니다. 운영 보충을 위한 `[metadata-only]` 커밋은 목록/번역을 다시 수집하지 않고 설명과 캐시만 갱신합니다. 예약 실행은 항상 전체 일일 작업을 실행합니다.

### 언어 필터
- 기존 영어/기타를 영어·일본어로 분리하고 한국어를 유지합니다. 실제 목록에 나타난 다른 언어는 한국어 이름으로 자동 추가하며, 판별이 어려운 영상은 언어 미확인으로 표시합니다. 채널/롱폼/쇼츠/저장 목록과 URL 언어 조건에 적용됩니다.
- YouTube snippet.defaultAudioLanguage → defaultLanguage 순으로 사용하며 지역 코드는 기본 언어로 묶습니다. 언어 정보가 없으면 원문 제목·설명을 경량 로컬 감지(franc-min 6.2.0, 문자 체계)로 보조 판별합니다. 번역된 한국어 제목은 판별에 사용하지 않습니다.
- 채널은 수집된 영상의 언어를 집계해 분류하며 여러 언어를 지속적으로 게시하면 해당 언어의 채널 필터에도 포함됩니다. 관리자 추가·인증 사용자 채널 신청에서도 일본어와 다른 언어를 선택할 수 있습니다.
- 매일 metadata 작업에서 신규/변경/미분류 영상 언어를 보충하고, 캐시 배포 전에 채널 언어를 갱신합니다. 확정 언어는 RSS/공개 페이지의 임시 분류로 덮어쓰지 않습니다. 기존 제목·번역·태그·표시/삭제 상태는 보존합니다.

### 즐겨찾기 인증
- 채널·롱폼·쇼츠의 카드/상세 즐겨찾기는 이메일 인증 로그인 필수입니다. 비로그인·미인증·익명 계정은 저장하지 않고 인증 창을 열며, 인증 완료 후 선택한 항목을 계정에 저장합니다. 취소하면 저장하지 않습니다.
- Supabase 상태 테이블 INSERT/UPDATE 정책에서도 auth.users의 실제 이메일 인증 상태와 소유자를 검사하므로 API를 직접 호출해도 미인증 즐겨찾기를 저장할 수 없습니다.
- 기존 계정 즐겨찾기는 보존합니다. 과거 브라우저 즐겨찾기는 비로그인 화면에 표시하지 않고, 인증 로그인 후 사용자가 기록 가져오기를 선택하면 계정으로 옮길 수 있습니다. 시청 완료·메모의 비로그인 저장은 유지합니다.

### 영상·쇼츠 개인화 추천
- 추천순은 공개 지표와 인증된 계정의 즐겨찾기·시청 완료 기록을 사용합니다. 로그인 전 또는 기록이 없으면 공개 지표로 추천합니다. 기존 채널 우선순위(rank)는 영상 추천에 사용하지 않습니다. 채널 파인더 정렬은 유지합니다.
- 공개 점수: 로그 조회수35%, 공개 좋아요 반응률20%(표본200회 보정), 일평균 조회수25%, 최신성20%(120일 지수 감쇠). 좋아요 미제공 시 해당 가중치를 제외하고 재정규화합니다. 날짜 없는 영상은 최신성/조회 속도를 추측하지 않습니다. 롱폼과 쇼츠는 각 목록 안에서 정렬합니다.
- 기록이 있으면 공개 점수55%+채널/주제/해시태그 관심도45%. 즐겨찾기4, 시청 완료2의 신호를 누적합니다. 시청 완료 영상은0.18, 이미 저장한 영상은0.04 감점하여 새로운 학습 후보를 우선합니다. 점수가 같으면 최신 날짜와 ID로 일관되게 정렬합니다.
- 개인 프로필은 현재 로그인 계정의 기존 비공개 학습 기록으로 브라우저에서 계산합니다. 메모 내용·다른 사용자 기록·YouTube 계정의 시청/좋아요 이력은 읽지 않으며 공개 캐시나 외부 AI로 전송하지 않습니다. 로그아웃 즉시 공개 추천으로 복귀합니다.
- 매일03:00 KST 기존4개 metadata shard에서 videos.list(statistics,snippet) 최대50ID씩 조회하여 공식 조회수·좋아요·게시일을 갱신합니다. 설명 조회와 통계 조회가 shard당200회/전체800회 상한 및20분 실행 시간을 공유합니다. 정상 공개 영상 약1.8만개는 약360회/일이며 초기/미처리/누락 지표를 먼저 확인합니다. 통계는23시간 이후 재확인, 접근 불가 영상은 기존값 보존 후 다음날 확인합니다.
- 기존 제목/번역/태그/표시·삭제 상태는 보존합니다. API 키는 GitHub Actions Secret에서만 사용합니다. 기존 첫 화면 경량 캐시/미리보기 및 전체 영상 지연 다운로드를 유지하며, 전체 데이터 도착 시 전역 개인화 순서를 갱신합니다.

### 이용 안내와 기능 변경 시 문서 갱신
- 상단/홈/푸터의 이용 안내(#help), 3단계 시작 카드, 메뉴 지도, 검색·필터·추천, 재생·한국어 자막/더빙, 인증 로그인·기록, 채널 신청, 관리자 기능과 FAQ를 제공합니다. 실제 방문자 UI 예시에1·2·3표식을 겹쳐 표시하고 번호별 설명과 연결합니다. 긴 설명 생략·재생 영역 예시는 명시하며 실제 이메일/개인 기록은 캡처하지 않습니다.
- 안내 코드·CSS는 #help 진입 때만 로드하고, 두 JPEG 그림(합계 약155KB)은 지연 로딩합니다. 안내는 카탈로그나 인증 서버가 연결되지 않아도 읽을 수 있습니다. 사진은 크게 보기 링크로 확대할 수 있습니다.
- 사용자 요구에 따라 기능을 추가·변경할 때 AGENTS.md의 지침을 적용하여 src/help.js, HELP_UPDATED, 관련 FAQ·메뉴·그림과 테스트를 같은 작업에서 갱신합니다. tests/help.test.cjs는 새 메뉴에 안내가 누락되면 실패합니다. 새 기능 추가 시에도 안내 갱신을 완료 조건으로 유지합니다.
- 검증: npm run build; node --test tests/help.test.cjs; node tests/help-browser.cjs. UI 예시 재생성: node scripts/capture-help-screens.cjs (TEST_URL로 개발 서버 지정 가능). API 업로드 방식에서는 scripts/prepare-upload.cjs --help-assets 출력으로 base64 Git blob을 만든 뒤 원본/배포 경로에 같은 SHA를 사용합니다.

새 주소의 Pages 배포는 `pages/copilot-channel-library.yml`을 사용합니다. 새 저장소의 **Publish Copilot Channel Library** 워크플로가 원본 저장소의 `channel-library/index.html`과 `channels/`의 화면 자산을 게시합니다. 화면 파일을 바꾸면 필요에 따라 이 작업을 수동 실행할 수 있으며 매일 한국시간 04:25에도 실행됩니다. 카탈로그는 원본의 공개 캐시를 직접 읽어 기존 03:00 수집 완료 후 반영됩니다. 기존 주소의 이동 파일은 `pages/legacy-index.html`입니다.
