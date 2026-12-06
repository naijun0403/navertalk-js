/*
 * Copyright 2024 naijun0403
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

import type { ActionEvent } from './action';
import type { EchoEvent } from './echo';
import type { FriendEvent } from './friend';
import type { LeaveEvent } from './leave';
import type { OpenEvent } from './open';
import type { PersistentMenuEvent } from './persistentMenu';
import type { SendEvent } from './send';

export type IncomingEventType = 'open' | 'leave' | 'friend' | 'send' | 'echo' | 'action';
export type EventType = IncomingEventType | 'persistentMenu';

/**
 * basic incoming event interface
 * @reference https://github.com/navertalk/chatbot-api?tab=readme-ov-file#%EC%9D%B4%EB%B2%A4%ED%8A%B8-%EA%B8%B0%EB%B3%B8-%EA%B5%AC%EC%A1%B0
 */
export interface Event<TOptions = Record<string, unknown>, TEvent extends IncomingEventType = IncomingEventType> {
    event: TEvent;
    options?: TOptions;
    user: string;
}

export interface UnknownWebhookEvent {
    event: string;
    options?: unknown;
    user?: string;
    [key: string]: unknown;
}

export type IncomingEvent = OpenEvent | LeaveEvent | FriendEvent | SendEvent | EchoEvent | ActionEvent;
export type OutgoingEvent = SendEvent | ActionEvent | PersistentMenuEvent;
export type WebhookEventPayload = IncomingEvent | UnknownWebhookEvent;

const incomingEventTypes = new Set<IncomingEventType>(['open', 'leave', 'friend', 'send', 'echo', 'action']);

/**
 * 웹훅 바디가 최소한 `{ event: string }` 형태의 객체인지 확인한다.
 * (null 같은 바디가 그대로 흘러가면 이벤트 처리 중 TypeError로 프로세스가 죽는다)
 */
export function isWebhookEventPayload(value: unknown): value is WebhookEventPayload {
    return typeof value === 'object'
        && value !== null
        && !Array.isArray(value)
        && typeof (value as { event?: unknown }).event === 'string';
}

export function isIncomingEvent(payload: WebhookEventPayload): payload is IncomingEvent {
    return incomingEventTypes.has(payload.event as IncomingEventType) && typeof payload.user === 'string';
}

export * from './echo';
export * from './open';
export * from './leave';
export * from './friend';
export * from './send';
export * from './action';
export * from './persistentMenu';
