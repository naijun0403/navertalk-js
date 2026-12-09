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

    /** @internal */
    async dispatch<E extends DispatchableClientEvent>(event: E, ...args: Parameters<ClientEvent[E]>): Promise<void> {
        // once() 리스너가 제거되도록 래퍼째 호출한다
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

        void this._scheduler.schedule(payload.user, async () => {
            await this.dispatch('on_event', payload);
            await this._eventHandler.handle(payload);
        });
    }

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
    talkHost: string;
    /** ms */
    requestTimeout: number;
    sequentialPerUser: boolean;
    maxConcurrency: number;
}
