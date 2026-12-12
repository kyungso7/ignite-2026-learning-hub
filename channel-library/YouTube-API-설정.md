# 설명 해시태그 전체 수집 설정

제목·채널·쇼츠 목록 갱신은 이미 API 키 없이 동작합니다. 전체 영상의 설명을 안정적으로 보충하려면 공개 메타데이터용 YouTube Data API 키를 한 번 등록합니다. 공개 페이지 조회는 서버별로 HTTP 429 제한이 발생할 수 있어 전체 보충 용도로 보장되지 않습니다.

1. [Google Cloud Console](https://console.cloud.google.com/apis/library/youtube.googleapis.com)에서 프로젝트를 선택하고 **YouTube Data API v3**를 사용 설정합니다.
2. **API 및 서비스 → 사용자 인증 정보 → 사용자 인증 정보 만들기 → API 키**에서 키를 발급합니다. API 제한은 **YouTube Data API v3**로 지정합니다. OAuth나 유튜브 계정 접근 권한은 필요하지 않습니다.
3. [GitHub Actions 비밀값 설정](https://github.com/kyungso7/ignite-2026-learning-hub/settings/secrets/actions)에서 **New repository secret**을 누릅니다. 이름은 `YOUTUBE_API_KEY`, 값은 발급한 키로 등록합니다. 키를 소스 코드나 채팅에 붙여 넣지 않습니다.
4. [Daily Channel Library sync](https://github.com/kyungso7/ignite-2026-learning-hub/actions/workflows/channel-library-daily.yml)에서 **Run workflow**로 실행합니다. 이후에는 매일 한국시간 03:00 예약에서 자동으로 사용합니다.

이미 아는 영상 ID를 `videos.list`로 50개씩 묶어 설명만 읽습니다. `search.list`는 호출하지 않습니다. 약 18,000개 영상의 최초 보충은 약 360 units이며 기본 일반 API 일일 한도 10,000 units 안에서 처리합니다. 실행당 최대 800 units로 제한하고 신규/제목 변경 영상과 30일이 지난 설명만 다시 조회합니다. 비공개·삭제·응답 누락 영상은 기존 값을 유지하고 재시도합니다.

참고: [API 키 발급](https://developers.google.com/youtube/data/guides/authentication), [50개 ID 일괄 조회](https://developers.google.com/youtube/data/reference/rest/v3/videos/list), [공식 할당량 표](https://developers.google.com/youtube/data/determine_quota_cost), [GitHub 비밀값 등록](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets).
