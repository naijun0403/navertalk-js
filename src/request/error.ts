/*
 * Copyright 2026 naijun0403
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * 톡톡 API 호출 자체가 실패했을 때 던지는 에러
 *
 * - 네트워크 오류 / 타임아웃: `status`가 없고 `cause`에 원인이 담긴다.
 * - 응답이 EventResult 형식이 아님(예: 게이트웨이의 HTML 에러 페이지): `status`, `body`가 담긴다.
 *
 * API가 `{ success: false, ... }`를 정상적으로 돌려준 경우는 에러가 아니라 EventResult로 반환된다.
 */
export class TalkRequestError extends Error {
    readonly name = 'TalkRequestError';

    constructor(
        message: string,
        readonly status?: number,
        readonly body?: string,
        options?: ErrorOptions,
    ) {
        super(message, options);
    }
}
