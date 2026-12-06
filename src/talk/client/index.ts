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

import { type WebhookClient } from '../../webhook';
import { type EventHandler, NaverTalkEventHandler } from '../event';
import { isIncomingEvent, type WebhookEventPayload } from '../../event';
import { type ClientEvent, type DispatchableClientEvent } from './event';
import { TalkClientSession } from './session';
import { EventScheduler } from './scheduler';
import { TypedEmitter } from 'tiny-typed-emitter';
import { MenuController } from '../menu';

export class TalkClient extends TypedEmitter<ClientEvent> {
    private readonly _session: TalkClientSession;
    private readonly _eventHandler: EventHandler;
    private readonly _menuController: MenuController;
    private readonly _scheduler: EventScheduler;

    private constructor(
        private _webhook: WebhookClient,
        _authorization: string,
        _options: ClientOptions,
    ) {
        super();
        this._session = new TalkClientSession(_authorization, _options);
        this._eventHandler = new NaverTalkEventHandler(this._session, this);
        this._menuController = new MenuController(this._session);
        this._scheduler = new EventScheduler(
            { maxConcurrency: _options.maxConcurrency, sequentialPerKey: _options.sequentialPerUser },
            error => this.reportError(error),
        );
    }

    get menuController() {
        return this._menuController;
    }

    async start() {
        this._webhook.on('on_event', this.handleEvent.bind(this));
        this._webhook.on('error', error => this.reportError(error));
        try {
            await this._webhook.initialize();
        } catch (error) {
            this.reportError(error);
        }
    }

    /**
     * 리스너를 등록 순서대로 실행하고 모두 끝날 때까지 기다린다.
     *
     * EventEmitter.emit()은 async 리스너가 반환한 Promise를 버리기 때문에
     * 리스너의 에러가 unhandled rejection이 되어 프로세스를 죽였다. 여기서는 on_error로 보낸다.
     *
     * @internal 이벤트 핸들러에서 사용한다.
     */
    async dispatch<E extends DispatchableClientEvent>(event: E, ...args: Parameters<ClientEvent[E]>): Promise<void> {
        // rawListeners()는 once() 래퍼를 포함하므로 호출하면 once 리스너가 정상적으로 제거된다
        for (const listener of this.rawListeners(event)) {
            try {
                await (listener as (...listenerArgs: Parameters<ClientEvent[E]>) => unknown).apply(this, args);
            } catch (error) {
                this.reportError(error);
            }
        }
    }

    private handleEvent(payload: WebhookEventPayload): void {
        if (!isIncomingEvent(payload)) {
            this.reportError(new Error(`Unhandled event: ${payload.event}`));
            return;
        }

        // schedule()은 reject되지 않는다 (작업 에러는 reportError로 전달됨)
        void this._scheduler.schedule(payload.user, async () => {
            await this.dispatch('on_event', payload);
            await this._eventHandler.handle(payload);
        });
    }

    /** 절대 throw 하지 않는다. on_error 리스너가 없으면 에러가 묻히지 않도록 콘솔에 남긴다. */
    private reportError(error: unknown): void {
        const err = error instanceof Error ? error : new Error(String(error));
        const listeners = this.rawListeners('on_error');

        if (listeners.length === 0) {
            console.error('[navertalk-js] unhandled error (add an on_error listener to handle it):', err);
            return;
        }

        for (const listener of listeners) {
            try {
                const result: unknown = listener.call(this, err);
                if (result instanceof Promise) {
                    result.catch(listenerError => console.error('[navertalk-js] on_error listener failed:', listenerError));
                }
            } catch (listenerError) {
                console.error('[navertalk-js] on_error listener failed:', listenerError);
            }
        }
    }

    static async create(
        webhook: WebhookClient,
        authorization: string,
        options: Partial<ClientOptions> = {}
    ): Promise<TalkClient> {
        return new TalkClient(webhook, authorization, {
            talkHost: options.talkHost ?? 'https://gw.talk.naver.com',
            requestTimeout: options.requestTimeout ?? 10_000,
            sequentialPerUser: options.sequentialPerUser ?? true,
            maxConcurrency: options.maxConcurrency ?? 100,
        });
    }
}

export interface ClientOptions {
    /** 톡톡 API 호스트. 기본값: https://gw.talk.naver.com */
    talkHost: string;

    /** 톡톡 API 요청 하나의 타임아웃(ms). 초과하면 TalkRequestError를 던진다. 기본값: 10000 */
    requestTimeout: number;

    /**
     * 같은 유저의 이벤트를 도착 순서대로 하나씩 처리한다. 기본값: true
     *
     * 끄면 같은 유저가 연달아 보낸 메시지의 핸들러가 동시에 실행될 수 있다.
     * 켜져 있을 때 핸들러가 끝나지 않으면 그 유저의 다음 이벤트도 처리되지 않으니
     * 핸들러 안의 외부 호출에는 타임아웃을 거는 것이 좋다.
     */
    sequentialPerUser: boolean;

    /** 동시에 실행되는 이벤트 처리 작업의 최대 개수. 제한을 없애려면 Infinity. 기본값: 100 */
    maxConcurrency: number;
}
