
"use strict";

/* =========================================================
   SYSTEM — PERSONAL PROGRESSION INTERFACE
   APPLICATION ENGINE
   ========================================================= */

(() => {

    const DB = window.SystemData;

    if (!DB) {
        console.error("SYSTEM: data.js is missing.");
        return;
    }

    let state = DB.load();

    const ATTRIBUTES = {
        STR: "Strength",
        INT: "Intelligence",
        WIS: "Wisdom",
        CHA: "Charisma",
        CON: "Constitution"
    };

    const ATTRIBUTE_KEYS = Object.keys(ATTRIBUTES);

    const POOLS = ["daily", "weekly", "side"];

    const PANEL_NAMES = {
        profile: "SYSTEM STATUS",
        attributes: "CORE ATTRIBUTES",
        statistics: "PERSONAL STATISTICS",
        skills: "SKILL LIBRARY",
        habits: "HABIT MATRIX",
        quests: "QUEST SYSTEM",
        streaks: "CONSISTENCY",
        effects: "STATUS EFFECTS",
        treasury: "REWARD TREASURY",
        calendar: "SYSTEM CHRONICLE",
        analytics: "SYSTEM ANALYTICS",
        settings: "SYSTEM CONFIGURATION"
    };

    const UI = {
        panel: null,
        tab: null,
        editorCallback: null,
        selectedDate: today(),
        calendarDate: new Date(),
        analyticsRange: "month",
        questPool: "daily",
        wheelBusy: false,
        lastDate: today(),
        previousFocus: null,
        achievementQueue: [],
        achievementOpen: false
    };


    /* =====================================================
       01. GENERAL UTILITIES
       ===================================================== */

    const $ = id => document.getElementById(id);

    const uid = () =>
        globalThis.crypto?.randomUUID?.() ||
        `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    function number(value, fallback = 0) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    function positive(value, fallback = 0) {
        return Math.max(0, number(value, fallback));
    }

    function integer(value, fallback = 0) {
        return Math.round(number(value, fallback));
    }

    function clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
    }

    function escapeHTML(value = "") {
        return String(value).replace(/[&<>"']/g, c => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[c]);
    }

    const esc = escapeHTML;

    function formatNumber(value, digits = 0) {
        return number(value).toLocaleString(undefined, {
            maximumFractionDigits: digits
        });
    }

    function cents(value) {
        return Math.round(number(value) * 100);
    }

    function money(value) {
        try {
            return new Intl.NumberFormat(undefined, {
                style: "currency",
                currency: state.settings.currency || "EUR"
            }).format(number(value) / 100);
        } catch {
            return `${(number(value) / 100).toFixed(2)}`;
        }
    }

    function dateKey(date = new Date()) {
        const d = new Date(date);

        return [
            d.getFullYear(),
            String(d.getMonth() + 1).padStart(2, "0"),
            String(d.getDate()).padStart(2, "0")
        ].join("-");
    }

    function today() {
        return dateKey(new Date());
    }

    function parseDate(key) {
        const [y, m, d] = key.split("-").map(Number);
        return new Date(y, m - 1, d, 12);
    }

    function shiftDate(key, amount) {
        const d = parseDate(key);
        d.setDate(d.getDate() + amount);
        return dateKey(d);
    }

    function weekStart(key = today()) {
        const d = parseDate(key);
        const day = (d.getDay() + 6) % 7;
        d.setDate(d.getDate() - day);
        return dateKey(d);
    }

    function monthStart(key = today()) {
        return `${key.slice(0, 7)}-01`;
    }

    function readableDate(key) {
        return parseDate(key).toLocaleDateString(undefined, {
            day: "numeric",
            month: "long",
            year: "numeric"
        });
    }

    function dateRange(start, end) {
        const result = [];
        let cursor = start;

        while (cursor <= end && result.length < 4000) {
            result.push(cursor);
            cursor = shiftDate(cursor, 1);
        }

        return result;
    }

    function duration(ms) {
        if (ms <= 0) return "Expired";

        const seconds = Math.floor(ms / 1000);
        const days = Math.floor(seconds / 86400);
        const hours = Math.floor(seconds / 3600) % 24;
        const minutes = Math.floor(seconds / 60) % 60;
        const secs = seconds % 60;

        const time = [hours, minutes, secs]
            .map(v => String(v).padStart(2, "0"))
            .join(":");

        return days ? `${days}d ${time}` : time;
    }

    function save() {
        try {
            DB.save(state);
            $("save-status").textContent = "ALL DATA SAVED";
        } catch (error) {
            $("save-status").textContent = "SAVE FAILED";
            notify("Storage error. Export a backup.", "error");
            console.error(error);
        }
    }

    function commit(refresh = true) {
        evaluateSystem();
        save();
        renderDashboard();

        if (refresh && UI.panel) {
            renderWindow();
        }
    }

    function empty(message) {
        return `<div class="empty-state">${esc(message)}</div>`;
    }

    function progress(value, max = 100, extra = "") {
        const p = max > 0
            ? clamp(value / max * 100, 0, 100)
            : 0;

        return `
            <div class="progress-track ${extra}">
                <div class="progress-fill"
                     style="width:${p}%"></div>
            </div>
        `;
    }

    function action(label, name, id = "", extra = "") {
        return `
            <button class="button ${extra}"
                    data-action="${esc(name)}"
                    data-id="${esc(id)}">
                ${esc(label)}
            </button>
        `;
    }

    function iconAction(label, name, id = "") {
        return `
            <button class="icon-button"
                    data-action="${esc(name)}"
                    data-id="${esc(id)}"
                    aria-label="${esc(label)}">
                ${esc(label)}
            </button>
        `;
    }

    function section(title, body, extra = "") {
        return `
            <section class="detail-section ${extra}">
                <div class="section-heading">${esc(title)}</div>
                ${body}
            </section>
        `;
    }

    function metric(label, value) {
        return `
            <div class="metric">
                <div class="eyebrow">${esc(label)}</div>
                <div class="metric-value">${esc(value)}</div>
            </div>
        `;
    }

    function row(label, value) {
        return `
            <div class="detail-row">
                <span>${esc(label)}</span>
                <strong>${esc(value)}</strong>
            </div>
        `;
    }

    function notify(message, type = "normal") {
        const el = document.createElement("div");
        el.className = `notification ${type}`;
        el.textContent = message;

        $("notification-container").appendChild(el);

        setTimeout(() => el.classList.add("visible"), 10);

        setTimeout(() => {
            el.classList.remove("visible");
            setTimeout(() => el.remove(), 300);
        }, 3000);
    }

    function achievement(title, details, label = "SYSTEM NOTIFICATION") {
        UI.achievementQueue.push({ title, details, label });
        showNextAchievement();
    }

    function showNextAchievement() {
        if (UI.achievementOpen || !UI.achievementQueue.length) {
            return;
        }

        const item = UI.achievementQueue.shift();

        UI.achievementOpen = true;

        $("achievement-label").textContent = item.label;
        $("achievement-title").textContent = item.title;
        $("achievement-details").textContent = item.details;
        $("achievement-overlay").hidden = false;
    }


    /* =====================================================
       02. EVENT LEDGER
       ===================================================== */

    function activeEvents() {
        return state.events.filter(e => !e.void);
    }

    function eventByKey(key) {
        return state.events.find(e => e.key === key && !e.void);
    }

    function eventTotal(field, filter = () => true) {
        return activeEvents()
            .filter(filter)
            .reduce((sum, e) => sum + number(e[field]), 0);
    }

    function normalizeRewards(rewards = {}) {
        return {
            xp: positive(rewards.xp),
            money: Math.max(0, integer(rewards.money)),
            attributes: Object.fromEntries(
                ATTRIBUTE_KEYS.map(k => [
                    k,
                    positive(rewards.attributes?.[k])
                ])
            ),
            skills: Object.fromEntries(
                Object.entries(rewards.skills || {})
                    .map(([id, value]) => [id, positive(value)])
            ),
            effects: Array.isArray(rewards.effects)
                ? rewards.effects
                : []
        };
    }

    function currentBalance() {
        return integer(state.settings.startingBalance) +
            eventTotal("money") +
            state.transactions.reduce(
                (sum, t) => sum + integer(t.amount), 0
            );
    }

    function earnedBetween(start, end = today()) {
        return eventTotal("money", e =>
            e.date >= start && e.date <= end
        );
    }

    function totalSpent() {
        return state.transactions
            .filter(t => t.amount < 0 && t.type === "spending")
            .reduce((sum, t) => sum - t.amount, 0);
    }

    function limitedMoney(amount, date) {
        let result = Math.max(0, integer(amount));

        const limits = [
            [state.settings.dailyLimit, date],
            [state.settings.weeklyLimit, weekStart(date)],
            [state.settings.monthlyLimit, monthStart(date)]
        ];

        for (const [limit, start] of limits) {
            if (number(limit) > 0) {
                const end = start === date
                    ? date
                    : start === weekStart(date)
                        ? shiftDate(start, 6)
                        : dateKey(new Date(
                            parseDate(start).getFullYear(),
                            parseDate(start).getMonth() + 1,
                            0
                        ));

                result = Math.min(
                    result,
                    Math.max(0, limit - earnedBetween(start, end))
                );
            }
        }

        return result;
    }

    function grantReward({
        key,
        name,
        type,
        sourceId = "",
        rewards = {},
        date = today(),
        multiplier = true
    }) {
        if (eventByKey(key)) return null;

        const r = normalizeRewards(rewards);

        const useModifiers = multiplier && date === today();

        const xpMultiplier = useModifiers
            ? getMultiplier("xp", type)
            : 1;

        const skillMultiplier = useModifiers
            ? getMultiplier("skill", type)
            : 1;

        const attributeMultiplier = useModifiers
            ? getMultiplier("attribute", type)
            : 1;

        const moneyMultiplier = useModifiers &&
            state.settings.moneyMultipliers
            ? getMultiplier("money", type)
            : 1;

        const event = {
            id: uid(),
            key,
            name,
            type,
            sourceId,
            date,
            timestamp: Date.now(),
            xp: Math.round(r.xp * xpMultiplier),
            money: limitedMoney(
                Math.round(r.money * moneyMultiplier),
                date
            ),
            skills: {},
            attributes: {},
            void: false
        };

        for (const [id, amount] of Object.entries(r.skills)) {
            event.skills[id] = Math.round(
                amount * skillMultiplier
            );
        }

        for (const [key, amount] of Object.entries(r.attributes)) {
            event.attributes[key] = Math.round(
                amount * attributeMultiplier
            );
        }

        state.events.push(event);

        for (const effectId of r.effects) {
            activateEffect(effectId, event.id);
        }

        return event;
    }

    function reverseReward(key) {
        const event = eventByKey(key);

        if (!event) return;

        event.void = true;

        state.activeEffects = state.activeEffects.filter(
            e => e.sourceEvent !== event.id
        );
    }

    function rewardSummary(event) {
        if (!event) return "";

        const parts = [];

        if (event.xp) {
            parts.push(`+${event.xp} XP`);
        }

        if (event.money) {
            parts.push(`+${money(event.money)}`);
        }

        for (const [key, value] of Object.entries(event.attributes)) {
            if (value) parts.push(`${key} +${value} XP`);
        }

        for (const [id, value] of Object.entries(event.skills)) {
            const skill = state.skills.find(s => s.id === id);
            if (skill && value) {
                parts.push(`${skill.name} +${value} XP`);
            }
        }

        return parts.join(" · ") || "Progress recorded";
    }


    /* =====================================================
       03. PROGRESSION
       ===================================================== */

    function requiredXP(level, config = {}) {
        const base = Math.max(1, number(config.baseXP, 100));
        const growth = positive(config.growth, 10);
        const mode = config.curve || "exponential";

        if (mode === "custom") {
            const values = config.thresholds || [];

            return Math.max(
                1,
                number(values[level - 1], values.at(-1) || base)
            );
        }

        if (mode === "linear") {
            return Math.max(
                1,
                Math.round(base + (level - 1) * growth)
            );
        }

        return Math.max(
            1,
            Math.round(base * Math.pow(1 + growth / 100, level - 1))
        );
    }

    function calculateLevel(totalXP, config = {}) {
        let level = Math.max(1, integer(config.startLevel, 1));
        let remaining = positive(totalXP);

        const maxLevel = Math.max(
            level,
            integer(config.maxLevel || 1000)
        );

        let required = requiredXP(level, config);

        while (remaining >= required && level < maxLevel) {
            remaining -= required;
            level++;
            required = requiredXP(level, config);
        }

        return {
            level,
            xp: remaining,
            required,
            total: totalXP,
            percent: clamp(remaining / required * 100, 0, 100),
            maxed: level >= maxLevel
        };
    }

    function playerProgress() {
        return calculateLevel(
            eventTotal("xp"),
            state.settings.progression
        );
    }

    function skillProgress(skill) {
        const xp = activeEvents().reduce(
            (sum, e) => sum + number(e.skills?.[skill.id]), 0
        );

        return calculateLevel(
            positive(skill.startXP) + xp,
            skill
        );
    }

    function attributeXP(key) {
        const direct = activeEvents().reduce(
            (sum, e) => sum + number(e.attributes?.[key]), 0
        );

        const derived = state.skills.reduce((sum, skill) => {
            const gained = Math.max(
                0,
                skillProgress(skill).level -
                number(skill.startLevel, 1)
            );

            return sum + gained *
                positive(skill.attributeRewards?.[key]);
        }, 0);

        return direct + derived;
    }

    function attributeProgress(key) {
        return calculateLevel(
            attributeXP(key),
            state.settings.attributeProgression
        );
    }

    function equippedTitle() {
        return state.titles.find(t =>
            t.id === state.equippedTitle &&
            state.unlockedTitles.includes(t.id)
        );
    }

    function completedQuestCount() {
        return activeEvents().filter(e =>
            ["fixed", "daily", "weekly", "side",
             "challenge", "timed"].includes(e.type)
        ).length;
    }

    function titleValue(title) {
        switch (title.condition) {
            case "level":
                return playerProgress().level;

            case "quests":
                return completedQuestCount();

            case "streak":
                return getStreak();

            case "skillLevel":
                return state.skills.filter(s =>
                    skillProgress(s).level >=
                    number(title.skillLevel, 10)
                ).length;

            case "attribute":
                return attributeProgress(
                    title.attribute || "INT"
                ).level;

            case "habits":
                return activeEvents().filter(
                    e => e.type === "habit"
                ).length;

            case "challenges":
                return activeEvents().filter(
                    e => ["challenge", "timed"].includes(e.type)
                ).length;

            default:
                return 0;
        }
    }

    function evaluateTitles() {
        for (const title of state.titles) {
            if (state.unlockedTitles.includes(title.id)) continue;

            if (titleValue(title) >= positive(title.target, 1)) {
                state.unlockedTitles.push(title.id);

                if (!state.equippedTitle) {
                    state.equippedTitle = title.id;
                }

                achievement(
                    title.name,
                    title.description || "A new title has been unlocked.",
                    "TITLE ACQUIRED"
                );
            }
        }
    }


    /* =====================================================
       04. STREAKS AND STATUS EFFECTS
       ===================================================== */

    function fixedTasks() {
        return state.fixedTasks.filter(t => !t.archived);
    }

    function qualifiesForStreak(date) {
        const rule = state.settings.streakRule || "login";

        if (rule === "login") {
            return state.loginDays.includes(date);
        }

        if (rule === "activity") {
            return activeEvents().some(e =>
                e.date === date &&
                e.type !== "login"
            );
        }

        if (rule === "fixed") {
            const tasks = fixedTasks();

            return tasks.length > 0 && tasks.every(t =>
                eventByKey(`fixed:${t.id}:${date}`)
            );
        }

        if (rule === "daily") {
            const batch = state.batches.find(b =>
                b.pool === "daily" &&
                b.period === date
            );

            return !!batch &&
                batch.quests.length > 0 &&
                batch.quests.every(q => q.status === "completed");
        }

        return false;
    }

    function getStreak() {
        let cursor = today();

        if (!qualifiesForStreak(cursor)) {
            cursor = shiftDate(cursor, -1);
        }

        let streak = 0;

        while (qualifiesForStreak(cursor) && streak < 4000) {
            streak++;
            cursor = shiftDate(cursor, -1);
        }

        return streak;
    }

    function longestStreak() {
        let longest = 0;
        let current = 0;

        for (const date of dateRange(
            state.createdDate || today(),
            today()
        )) {
            if (qualifiesForStreak(date)) {
                current++;
                longest = Math.max(longest, current);
            } else {
                current = 0;
            }
        }

        return longest;
    }

    function streakMultiplier() {
        const streak = getStreak();

        const milestones = [...state.settings.streakMilestones]
            .sort((a, b) => a.days - b.days);

        let result = 1;

        for (const milestone of milestones) {
            if (streak >= milestone.days) {
                result = Math.max(
                    0,
                    number(milestone.multiplier, 1)
                );
            }
        }

        return result;
    }

    function activeEffects() {
        return state.activeEffects.filter(e =>
            !e.expires || e.expires > Date.now()
        );
    }

    function activateEffect(id, sourceEvent = "") {
        const template = state.effects.find(e => e.id === id);

        if (!template) return;

        const expires = number(template.hours) > 0
            ? Date.now() + template.hours * 3600000
            : null;

        const existing = state.activeEffects.find(e =>
            e.templateId === id &&
            (!e.expires || e.expires > Date.now())
        );

        if (existing && !template.stackable) {
            existing.expires = expires;
            existing.sourceEvent = sourceEvent;
            return;
        }

        state.activeEffects.push({
            id: uid(),
            templateId: id,
            name: template.name,
            type: template.type,
            target: template.target,
            scope: template.scope || "all",
            modifier: number(template.modifier),
            sourceEvent,
            activated: Date.now(),
            expires
        });
    }

    function getMultiplier(target = "xp", source = "all") {
        let base = target === "xp"
            ? streakMultiplier()
            : 1;

        let bonus = 0;

        const title = equippedTitle();

        if (title &&
            title.bonusTarget === target &&
            (!title.bonusScope ||
             title.bonusScope === "all" ||
             title.bonusScope === source)) {

            bonus += number(title.bonusPercent) / 100;
        }

        for (const effect of activeEffects()) {
            if (effect.target !== target) continue;

            if (effect.scope !== "all" &&
                effect.scope !== source) continue;

            bonus += number(effect.modifier) / 100;
        }

        return clamp(base * (1 + bonus), 0, 10);
    }

    function evaluateEffects() {
        state.activeEffects = activeEffects();

        for (const effect of state.effects) {
            let triggered = false;
            let period = today();

            if (effect.trigger === "allFixed") {
                const tasks = fixedTasks();

                triggered = tasks.length > 0 &&
                    tasks.every(t =>
                        eventByKey(`fixed:${t.id}:${today()}`)
                    );
            }

            if (effect.trigger === "allDaily") {
                const batch = currentBatch("daily");

                triggered = !!batch &&
                    batch.quests.length > 0 &&
                    batch.quests.every(q =>
                        q.status === "completed"
                    );
            }

            if (effect.trigger === "streak") {
                triggered = getStreak() >=
                    positive(effect.triggerValue, 1);

                period = `streak-${effect.triggerValue}`;
            }

            const key = `${effect.id}:${period}`;

            if (triggered && !state.effectTriggers.includes(key)) {
                state.effectTriggers.push(key);
                activateEffect(effect.id);
            }
        }
    }


    /* =====================================================
       05. DAILY LOGIN AND AUTOMATIC RESETS
       ===================================================== */

    function processLogin() {
        const date = today();

        if (state.loginDays.includes(date)) return;

        state.loginDays.push(date);

        grantReward({
            key: `login:${date}`,
            name: "Daily system login",
            type: "login",
            rewards: state.settings.loginRewards,
            date,
            multiplier: false
        });
    }

    function processExpirations() {
        for (const batch of state.batches) {
            if (batch.pool === "side") continue;

            const currentPeriod = batch.pool === "daily"
                ? today()
                : weekStart();

            if (batch.period >= currentPeriod) continue;

            for (const quest of batch.quests) {
                if (quest.status !== "active") continue;

                quest.status = "expired";
                quest.expiredAt = Date.now();

                if (quest.failureEffect) {
                    activateEffect(quest.failureEffect);
                }
            }
        }

        for (const challenge of state.challenges) {
            if (challenge.status !== "active") continue;

            if (challenge.end &&
                Date.now() > new Date(challenge.end).getTime()) {

                challenge.status = "expired";

                if (challenge.failureEffect) {
                    activateEffect(challenge.failureEffect);
                }
            }
        }

        state.activeEffects = activeEffects();
    }

    function evaluateSystem() {
        processExpirations();
        evaluateTitles();
        evaluateEffects();

        const level = playerProgress().level;

        if (level > number(state.lastKnownLevel, 1)) {
            achievement(
                `LEVEL ${level}`,
                "Your system level has increased.",
                "LEVEL UP"
            );
        }

        state.lastKnownLevel = level;
    }


    /* =====================================================
       06. QUEST ENGINE
       ===================================================== */

    function currentBatch(pool) {
        if (pool === "side") {
            return state.batches
                .filter(b => b.pool === "side")
                .at(-1);
        }

        const period = pool === "daily"
            ? today()
            : weekStart();

        return state.batches.find(b =>
            b.pool === pool &&
            b.period === period
        );
    }

    function canDraw(pool) {
        const batch = currentBatch(pool);

        if (!batch) return true;

        return pool === "side" &&
            batch.quests.every(q => q.status === "completed");
    }

    function eligibleQuests(pool) {
        return state.questPools[pool].filter(template => {
            if (template.archived) return false;

            const cooldown = positive(template.cooldown);

            if (!cooldown) return true;

            const cutoff = shiftDate(today(), -cooldown + 1);

            return !state.batches.some(batch =>
                batch.pool === pool &&
                batch.createdDate >= cutoff &&
                batch.quests.some(q =>
                    q.templateId === template.id
                )
            );
        });
    }

    function weightedDraw(items, count) {
        const available = [...items];
        const result = [];

        while (available.length && result.length < count) {
            const weights = available.map(q =>
                Math.max(0.01, number(q.weight, 1))
            );

            const total = weights.reduce((a, b) => a + b, 0);

            let random = Math.random() * total;
            let selected = available.length - 1;

            for (let i = 0; i < available.length; i++) {
                random -= weights[i];

                if (random <= 0) {
                    selected = i;
                    break;
                }
            }

            result.push(available.splice(selected, 1)[0]);
        }

        return result;
    }

    async function drawQuests(pool) {
        if (UI.wheelBusy || !canDraw(pool)) return;

        const available = eligibleQuests(pool);

        if (available.length < 3) {
            notify(
                "At least three eligible quests are required.",
                "error"
            );
            return;
        }

        UI.wheelBusy = true;

        const selected = weightedDraw(available, 3);

        const batch = {
            id: uid(),
            pool,
            period: pool === "weekly"
                ? weekStart()
                : pool === "side"
                    ? uid()
                    : today(),
            createdDate: today(),
            createdAt: Date.now(),
            quests: selected.map(template => ({
                ...structuredClone(template),
                templateId: template.id,
                id: uid(),
                status: "active",
                progress: 0,
                completedAt: null
            }))
        };

        // Persist immediately so refreshing cannot reroll.
        state.batches.push(batch);
        save();

        const wheel = $("quest-wheel");

        if (wheel) {
            wheel.style.transition =
                "transform 1.8s cubic-bezier(.12,.65,.12,1)";

            wheel.style.transform =
                `rotate(${1440 + Math.random() * 360}deg)`;
        }

        await new Promise(resolve => setTimeout(resolve, 1800));

        UI.wheelBusy = false;

        commit();

        notify("Three new quests assigned.");
    }

    function findQuest(id) {
        for (const batch of state.batches) {
            const quest = batch.quests.find(q => q.id === id);

            if (quest) return { quest, batch };
        }

        return null;
    }

    function completeQuest(id) {
        const result = findQuest(id);

        if (!result) return;

        const { quest, batch } = result;

        if (quest.status !== "active") return;

        quest.status = "completed";
        quest.completedAt = Date.now();
        quest.completedDate = today();

        const event = grantReward({
            key: `quest:${quest.id}`,
            name: quest.name,
            type: batch.pool,
            sourceId: quest.id,
            rewards: quest.rewards,
            multiplier: quest.multiplier !== false
        });

        commit();

        achievement(
            quest.name,
            rewardSummary(event),
            "QUEST COMPLETED"
        );
    }

    function undoQuest(id) {
        const result = findQuest(id);

        if (!result || result.quest.status !== "completed") {
            return;
        }

        const { quest, batch } = result;

        if (batch !== currentBatch(batch.pool)) {
            notify("Archived quest batches cannot be reopened.");
            return;
        }

        quest.status = "active";
        quest.completedAt = null;
        quest.completedDate = null;

        reverseReward(`quest:${quest.id}`);

        commit();
    }

    function toggleFixed(id, date = today()) {
        const task = state.fixedTasks.find(t => t.id === id);

        if (!task || date > today()) return;

        const key = `fixed:${id}:${date}`;

        if (eventByKey(key)) {
            reverseReward(key);
        } else {
            const event = grantReward({
                key,
                name: task.name,
                type: "fixed",
                sourceId: id,
                rewards: task.rewards,
                date,
                multiplier: task.multiplier !== false
            });

            notify(rewardSummary(event));
        }

        commit();
    }


    /* =====================================================
       07. CHALLENGES
       ===================================================== */

    function challengeProgress(id, value) {
        const challenge = state.challenges.find(c => c.id === id);

        if (!challenge || challenge.status !== "active") return;

        if (challenge.start &&
            Date.now() < new Date(challenge.start).getTime()) {

            notify("This challenge has not started yet.");
            return;
        }

        if (challenge.end &&
            Date.now() > new Date(challenge.end).getTime()) {

            processExpirations();
            commit();
            return;
        }

        challenge.progress = clamp(
            positive(value),
            0,
            Math.max(1, challenge.target)
        );

        if (challenge.progress >= challenge.target) {
            challenge.status = "completed";
            challenge.completedAt = Date.now();

            const event = grantReward({
                key: `challenge:${id}`,
                name: challenge.name,
                type: challenge.type || "challenge",
                sourceId: id,
                rewards: challenge.rewards,
                multiplier: challenge.multiplier !== false
            });

            achievement(
                challenge.name,
                rewardSummary(event),
                "CHALLENGE CLEARED"
            );
        }

        commit();
    }


    /* =====================================================
       08. HABIT ENGINE
       ===================================================== */

    function habitScheduled(habit, date) {
        if (date < habit.createdDate) return false;

        if (habit.archived) return false;

        const d = parseDate(date);

        if (habit.frequency === "weekdays") {
            return (habit.weekdays || []).includes(d.getDay());
        }

        if (habit.frequency === "weekly") {
            return d.getDay() === number(habit.weekday, 1);
        }

        if (habit.frequency === "monthly") {
            const lastDay = new Date(
                d.getFullYear(),
                d.getMonth() + 1,
                0
            ).getDate();

            return d.getDate() === Math.min(
                lastDay,
                number(habit.monthDay, 1)
            );
        }

        return true;
    }

    function habitValue(habit, date) {
        return number(state.habitLogs[habit.id]?.[date]);
    }

    function habitComplete(habit, date) {
        return habitValue(habit, date) >=
            Math.max(1, number(habit.target, 1));
    }

    function habitStreak(habit) {
        let cursor = today();
        let streak = 0;
        let checked = 0;

        if (habitScheduled(habit, cursor) &&
            !habitComplete(habit, cursor)) {

            cursor = shiftDate(cursor, -1);
        }

        while (cursor >= habit.createdDate && checked < 4000) {
            checked++;

            if (habitScheduled(habit, cursor)) {
                if (!habitComplete(habit, cursor)) break;
                streak++;
            }

            cursor = shiftDate(cursor, -1);
        }

        return streak;
    }

    function setHabitValue(id, date, value) {
        const habit = state.habits.find(h => h.id === id);

        if (!habit || date > today()) return;

        if (!habitScheduled(habit, date)) {
            notify("This habit is not scheduled for that day.");
            return;
        }

        state.habitLogs[id] ||= {};

        state.habitLogs[id][date] = positive(value);

        const key = `habit:${id}:${date}`;

        if (habitComplete(habit, date)) {
            if (!eventByKey(key)) {
                const event = grantReward({
                    key,
                    name: habit.name,
                    type: "habit",
                    sourceId: id,
                    rewards: habit.rewards,
                    date,
                    multiplier: habit.multiplier !== false
                });

                notify(rewardSummary(event));
            }

            if (habit.linkedFixed) {
                const task = state.fixedTasks.find(t =>
                    t.id === habit.linkedFixed
                );

                if (task) {
                    // Linked tasks are marked through the habit.
                    // Their reward is not granted a second time.
                    grantReward({
                        key: `fixed:${task.id}:${date}`,
                        name: task.name,
                        type: "fixed",
                        sourceId: task.id,
                        rewards: {},
                        date,
                        multiplier: false
                    });
                }
            }

        } else {
            reverseReward(key);

            if (habit.linkedFixed) {
                const linked = eventByKey(
                    `fixed:${habit.linkedFixed}:${date}`
                );

                if (linked &&
                    linked.xp === 0 &&
                    linked.money === 0) {

                    reverseReward(linked.key);
                }
            }
        }

        commit();
    }


    /* =====================================================
       09. SVG VISUALIZATIONS
       ===================================================== */

    function radarChart(large = false) {
        const values = ATTRIBUTE_KEYS.map(
            key => attributeProgress(key).level
        );

        const max = Math.max(10, Math.ceil(
            Math.max(...values) / 5
        ) * 5);

        const cx = 150;
        const cy = 125;
        const radius = 82;

        function point(i, fraction) {
            const angle = i * Math.PI * 2 / 5 - Math.PI / 2;

            return [
                cx + Math.cos(angle) * radius * fraction,
                cy + Math.sin(angle) * radius * fraction
            ];
        }

        let svg = `
            <svg class="radar-chart"
                 viewBox="0 0 300 255"
                 aria-label="Core attribute radar chart">
        `;

        for (let r = 1; r <= 5; r++) {
            const points = ATTRIBUTE_KEYS.map(
                (_, i) => point(i, r / 5).join(",")
            ).join(" ");

            svg += `
                <polygon class="radar-grid"
                         points="${points}"/>
            `;
        }

        ATTRIBUTE_KEYS.forEach((key, i) => {
            const [x, y] = point(i, 1);

            svg += `
                <line class="radar-axis"
                      x1="${cx}" y1="${cy}"
                      x2="${x}" y2="${y}"/>
            `;

            const [lx, ly] = point(i, 1.34);

            svg += `
                <text class="radar-label"
                      x="${lx}" y="${ly}"
                      text-anchor="middle">${key}</text>

                <text class="radar-value"
                      x="${lx}" y="${ly + 15}"
                      text-anchor="middle">${values[i]}</text>
            `;
        });

        const points = values.map((v, i) =>
            point(i, v / max).join(",")
        ).join(" ");

        svg += `<polygon class="radar-area" points="${points}"/>`;

        values.forEach((value, i) => {
            const [x, y] = point(i, value / max);

            svg += `
                <circle class="radar-point"
                        cx="${x}" cy="${y}" r="3"/>
            `;
        });

        svg += "</svg>";

        return `<div class="${large ? "radar-large" : ""}">${svg}</div>`;
    }

    function lineChart(values, labels = [], height = 130) {
        const width = 320;
        const padding = 12;

        if (!values.length) {
            return empty("No recorded data.");
        }

        const max = Math.max(...values, 1);
        const min = Math.min(...values, 0);
        const range = Math.max(1, max - min);

        const points = values.map((v, i) => {
            const x = padding +
                i / Math.max(1, values.length - 1) *
                (width - padding * 2);

            const y = height - padding -
                (v - min) / range *
                (height - padding * 2);

            return [x, y];
        });

        const path = points.map(([x, y], i) =>
            `${i ? "L" : "M"}${x},${y}`
        ).join(" ");

        const area = `${path}
            L${points.at(-1)[0]},${height - padding}
            L${points[0][0]},${height - padding} Z`;

        return `
            <svg class="line-chart"
                 viewBox="0 0 ${width} ${height + 15}">

                ${[0.25, 0.5, 0.75, 1].map(v => `
                    <line class="chart-grid"
                          x1="${padding}"
                          y1="${v * (height - padding)}"
                          x2="${width - padding}"
                          y2="${v * (height - padding)}"/>
                `).join("")}

                <path class="chart-area" d="${area}"/>
                <path class="chart-line" d="${path}"/>

                ${labels.length ? `
                    <text class="chart-label"
                          x="${padding}"
                          y="${height + 10}">
                        ${esc(labels[0])}
                    </text>
                    <text class="chart-label"
                          text-anchor="end"
                          x="${width - padding}"
                          y="${height + 10}">
                        ${esc(labels.at(-1))}
                    </text>
                ` : ""}

            </svg>
        `;
    }

    function calendarHTML(date, compact = false) {
        const year = date.getFullYear();
        const month = date.getMonth();

        const first = new Date(year, month, 1);
        const offset = (first.getDay() + 6) % 7;

        const days = new Date(year, month + 1, 0).getDate();

        let html = `<div class="calendar-grid">`;

        for (const day of ["M", "T", "W", "T", "F", "S", "S"]) {
            html += `<span class="calendar-weekday">${day}</span>`;
        }

        for (let i = 0; i < offset; i++) {
            html += `<span class="calendar-empty"></span>`;
        }

        for (let day = 1; day <= days; day++) {
            const key = dateKey(new Date(year, month, day));

            const count = activeEvents().filter(
                e => e.date === key
            ).length;

            const classes = [
                "calendar-day",
                key === today() ? "today" : "",
                key === UI.selectedDate ? "selected" : "",
                key > today() ? "future" : "",
                count ? `heat-${Math.min(4, count)}` : ""
            ].join(" ");

            if (compact) {
                html += `<span class="${classes}">${day}</span>`;
            } else {
                html += `
                    <button class="${classes}"
                            data-action="select-date"
                            data-id="${key}">
                        ${day}
                    </button>
                `;
            }
        }

        return html + "</div>";
    }

    function wheelHTML(pool) {
        const items = eligibleQuests(pool);

        if (!items.length) {
            return empty("Add quests to this suggestion pool.");
        }

        const count = items.length;
        const colors = [
            "#34234a", "#50336b",
            "#241a38", "#694585"
        ];

        let wedges = "";

        if (count === 1) {
            wedges = `
                <circle cx="150" cy="150" r="138"
                        fill="${colors[0]}"/>
            `;
        } else {
            items.forEach((q, i) => {
                const start = i / count * Math.PI * 2 -
                    Math.PI / 2;

                const end = (i + 1) / count * Math.PI * 2 -
                    Math.PI / 2;

                const middle = (start + end) / 2;

                const x1 = 150 + Math.cos(start) * 138;
                const y1 = 150 + Math.sin(start) * 138;
                const x2 = 150 + Math.cos(end) * 138;
                const y2 = 150 + Math.sin(end) * 138;

                const large = end - start > Math.PI ? 1 : 0;

                const tx = 150 + Math.cos(middle) * 93;
                const ty = 150 + Math.sin(middle) * 93;

                const angle = middle * 180 / Math.PI;

                wedges += `
                    <path d="M150,150 L${x1},${y1}
                             A138,138 0 ${large},1 ${x2},${y2} Z"
                          fill="${colors[i % colors.length]}"
                          stroke="#8b67ab"
                          stroke-width=".7"/>

                    ${count <= 24 ? `
                        <text x="${tx}" y="${ty}"
                              transform="rotate(${angle},${tx},${ty})"
                              text-anchor="middle"
                              dominant-baseline="middle"
                              fill="#ead7ff"
                              font-size="${count > 12 ? 7 : 10}">
                            ${esc(q.name.slice(0, 15))}
                        </text>
                    ` : ""}
                `;
            });
        }

        return `
            <div class="wheel-container">

                <div class="wheel-pointer">▼</div>

                <svg id="quest-wheel"
                     viewBox="0 0 300 300">

                    <circle cx="150" cy="150" r="145"
                            fill="#160f22"
                            stroke="#ac7ed7"/>

                    ${wedges}

                    <circle cx="150" cy="150" r="35"
                            fill="#130c1e"
                            stroke="#c595ee"/>

                    <text x="150" y="148"
                          text-anchor="middle"
                          fill="#dcb7ff"
                          font-size="24">◇</text>

                    <text x="150" y="164"
                          text-anchor="middle"
                          fill="#dcb7ff"
                          font-size="9">SYSTEM</text>

                </svg>

            </div>
        `;
    }


    /* =====================================================
       10. DASHBOARD RENDERING
       ===================================================== */

    function renderDashboard() {
        const player = playerProgress();
        const title = equippedTitle();

        $("player-level").textContent =
            String(player.level).padStart(2, "0");

        $("player-title").textContent = title
            ? `〈 ${title.name} 〉`
            : "〈 Untitled 〉";

        $("player-xp-bar").style.width = `${player.percent}%`;

        $("player-xp-text").textContent =
            `${formatNumber(player.xp)} / ` +
            `${formatNumber(player.required)} XP`;

        $("player-xp-percent").textContent =
            `${Math.floor(player.percent)}%`;

        $("dashboard-balance").textContent =
            money(currentBalance());

        $("dashboard-income").textContent =
            `+${money(earnedBetween(today()))} today`;

        $("dashboard-multiplier").textContent =
            `×${getMultiplier().toFixed(2)} XP`;

        $("dashboard-radar").innerHTML = radarChart();

        renderDashboardQuests();
        renderDashboardSkills();
        renderDashboardStatistics();
        renderDashboardHabits();

        $("dashboard-month").textContent =
            new Date().toLocaleDateString(undefined, {
                month: "long",
                year: "numeric"
            }).toUpperCase();

        $("dashboard-calendar").innerHTML =
            calendarHTML(new Date(), true);

        const effects = activeEffects();

        $("dashboard-effects").innerHTML = effects.length
            ? effects.slice(0, 2).map(e => `
                <div class="compact-row ${esc(e.type)}">
                    <span>${esc(e.name)}</span>
                    <strong>
                        ${e.modifier > 0 ? "+" : ""}
                        ${e.modifier}%
                    </strong>
                </div>
            `).join("")
            : empty("No active effects");

        $("dashboard-streak").textContent = getStreak();

        $("dashboard-treasury").innerHTML = `
            <div class="treasury-mini">
                <strong>${esc(money(currentBalance()))}</strong>
                <span class="muted small">Available budget</span>
            </div>
            <div class="compact-row">
                <span>Month</span>
                <span>+${esc(money(
                    earnedBetween(monthStart())
                ))}</span>
            </div>
        `;

        const dates = dateRange(
            shiftDate(today(), -6),
            today()
        );

        $("dashboard-analytics").innerHTML = lineChart(
            dates.map(date => eventTotal(
                "xp", e => e.date === date
            )),
            [],
            65
        );
    }

    function renderDashboardQuests() {
        const fixed = fixedTasks();

        const batch = currentBatch("daily");

        const tasks = fixed.slice(0, 2).map(t => ({
            name: t.name,
            done: !!eventByKey(`fixed:${t.id}:${today()}`)
        }));

        const random = batch?.quests || [];

        const html = `
            <div class="mini-label">FIXED DAILIES</div>

            ${tasks.length ? tasks.map(t => `
                <div class="compact-task ${t.done ? "done" : ""}">
                    <span>${t.done ? "✓" : "○"}</span>
                    <span>${esc(t.name)}</span>
                </div>
            `).join("") : empty("No fixed tasks")}

            <div class="mini-label">DAILY QUESTS</div>

            ${random.length ? random.map(q => `
                <div class="compact-task
                            ${q.status === "completed" ? "done" : ""}">
                    <span>${q.status === "completed" ? "✓" : "○"}</span>
                    <span>${esc(q.name)}</span>
                </div>
            `).join("") : empty("Awaiting quest draw")}
        `;

        $("dashboard-quests").innerHTML = html;
    }

    function renderDashboardSkills() {
        const skills = state.skills.filter(s => !s.archived);

        $("dashboard-skills").innerHTML = skills.length
            ? skills.slice(0, 4).map(skill => {
                const p = skillProgress(skill);

                return `
                    <div class="compact-skill">
                        <div class="compact-row">
                            <span>${esc(skill.name)}</span>
                            <span>Lv. ${p.level}</span>
                        </div>
                        ${progress(p.xp, p.required)}
                    </div>
                `;
            }).join("")
            : empty("Create your first skill");
    }

    function renderDashboardStatistics() {
        const stats = state.statistics.filter(
            s => s.dashboard !== false && !s.archived
        );

        $("dashboard-statistics").innerHTML = stats.length
            ? stats.slice(0, 5).map(stat => `
                <div class="compact-row">
                    <span>${esc(stat.name)}</span>
                    <strong>
                        ${esc(state.statLogs[stat.id]?.[today()] ?? "—")}
                        ${esc(stat.unit || "")}
                    </strong>
                </div>
            `).join("")
            : empty("Add personal statistics");
    }

    function renderDashboardHabits() {
        const habits = state.habits.filter(h => !h.archived);

        const dates = dateRange(
            weekStart(),
            shiftDate(weekStart(), 6)
        );

        $("dashboard-habits").innerHTML = habits.length
            ? `
                <div class="habit-mini-grid">

                    <span></span>

                    ${["M","T","W","T","F","S","S"]
                        .map(d => `<span class="muted">${d}</span>`)
                        .join("")}

                    ${habits.slice(0, 4).map(habit => `
                        <span class="habit-mini-name">
                            ${esc(habit.name)}
                        </span>

                        ${dates.map(date => `
                            <span class="habit-cell
                                ${habitComplete(habit, date) ? "complete" : ""}
                                ${!habitScheduled(habit, date) ? "rest" : ""}
                                ${date > today() ? "future" : ""}">
                            </span>
                        `).join("")}
                    `).join("")}

                </div>
            `
            : empty("No habits configured");
    }


    /* =====================================================
       11. EXPANDING WINDOW CONTROLLER
       ===================================================== */

    function openWindow(panel, source = null) {
        if (!PANEL_NAMES[panel]) return;

        UI.previousFocus = document.activeElement;
        UI.panel = panel;
        UI.tab = null;

        const overlay = $("overlay");
        const win = $("window");

        if (source) {
            const rect = source.getBoundingClientRect();

            win.style.setProperty(
                "--origin-x",
                `${rect.left + rect.width / 2}px`
            );

            win.style.setProperty(
                "--origin-y",
                `${rect.top + rect.height / 2}px`
            );
        }

        overlay.hidden = false;
        overlay.setAttribute("aria-hidden", "false");

        document.body.classList.add("window-open");

        renderWindow();

        requestAnimationFrame(() => {
            overlay.classList.add("visible");
            $("window-close").focus();
        });
    }

    function closeWindow() {
        if (!$("editor-overlay").hidden) {
            closeEditor();
        }

        $("overlay").classList.remove("visible");
        $("overlay").setAttribute("aria-hidden", "true");

        document.body.classList.remove("window-open");

        UI.panel = null;
        UI.tab = null;

        setTimeout(() => {
            if (!UI.panel) $("overlay").hidden = true;
        }, 200);

        UI.previousFocus?.focus?.();
    }

    function tabs(items, defaultTab) {
        if (!UI.tab || !items.some(t => t.id === UI.tab)) {
            UI.tab = defaultTab;
        }

        $("window-navigation").hidden = false;

        $("window-navigation").innerHTML = items.map(tab => `
            <button class="tab-button
                           ${UI.tab === tab.id ? "active" : ""}"
                    data-action="tab"
                    data-id="${esc(tab.id)}">
                ${esc(tab.label)}
            </button>
        `).join("");
    }

    function renderWindow() {
        if (!UI.panel) return;

        const scroll = $("window-content").scrollTop;

        $("window-title").textContent = PANEL_NAMES[UI.panel];

        $("window-navigation").hidden = true;
        $("window-navigation").innerHTML = "";

        $("window-footer").hidden = true;
        $("window-footer").innerHTML = "";

        const renderers = {
            profile: renderProfile,
            attributes: renderAttributes,
            statistics: renderStatistics,
            skills: renderSkills,
            habits: renderHabits,
            quests: renderQuests,
            streaks: renderStreaks,
            effects: renderEffects,
            treasury: renderTreasury,
            calendar: renderCalendar,
            analytics: renderAnalytics,
            settings: renderSettings
        };

        $("window-content").innerHTML =
            renderers[UI.panel]?.() || "";

        $("window-content").scrollTop = scroll;
    }


    /* =====================================================
       12. PROFILE AND TITLE WINDOWS
       ===================================================== */

    function renderProfile() {
        tabs([
            { id: "overview", label: "Overview" },
            { id: "titles", label: "Titles" }
        ], "overview");

        if (UI.tab === "titles") {
            return renderTitles();
        }

        const p = playerProgress();
        const title = equippedTitle();

        return `
            <div class="hero-status">

                <div class="eyebrow">SYSTEM LEVEL</div>

                <div class="hero-level">${p.level}</div>

                <div class="hero-title">
                    〈 ${esc(title?.name || "Untitled")} 〉
                </div>

                ${progress(p.xp, p.required)}

                <div class="split muted small">
                    <span>${formatNumber(p.xp)} XP</span>
                    <span>${formatNumber(p.required)} XP</span>
                </div>

            </div>

            <div class="metric-grid">

                ${metric("Total experience", formatNumber(p.total))}
                ${metric("System date", readableDate(today()))}
                ${metric("XP multiplier", `×${getMultiplier().toFixed(2)}`)}
                ${metric(
                    "Unlocked titles",
                    `${state.unlockedTitles.length} / ${state.titles.length}`
                )}

            </div>

            ${section("EQUIPPED TITLE",
                title ? `
                    <div class="title-card unlocked">
                        <h3>${esc(title.name)}</h3>
                        <p>${esc(title.description || "")}</p>
                        <span class="accent">
                            +${title.bonusPercent}%
                            ${esc(title.bonusTarget)}
                        </span>
                    </div>
                ` : empty("Complete achievements to unlock titles.")
            )}

            ${action(
                "VIEW REWARD TREASURY",
                "open-panel",
                "treasury",
                "secondary full"
            )}

            ${action(
                "PROGRESSION SETTINGS",
                "edit-progression",
                "",
                "secondary full"
            )}
        `;
    }

    function renderTitles() {
        return `
            <div class="section-toolbar">
                <span>${state.unlockedTitles.length} titles unlocked</span>
                ${action("+ CREATE", "edit-title", "", "primary")}
            </div>

            ${state.titles.map(title => {
                const unlocked =
                    state.unlockedTitles.includes(title.id);

                const equipped = state.equippedTitle === title.id;

                const value = titleValue(title);

                return `
                    <article class="title-card
                                    ${unlocked ? "unlocked" : "locked"}
                                    ${equipped ? "equipped" : ""}">

                        <div class="split">
                            <h3>${unlocked ? "◇" : "◈"} ${esc(title.name)}</h3>
                            ${iconAction("✎", "edit-title", title.id)}
                        </div>

                        <p>${esc(title.description || "")}</p>

                        <div class="accent small">
                            ${title.bonusPercent >= 0 ? "+" : ""}
                            ${title.bonusPercent}%
                            ${esc(title.bonusTarget)}
                            · ${esc(title.bonusScope || "all")}
                        </div>

                        ${progress(value, title.target)}

                        <div class="split small muted">
                            <span>${esc(title.condition)}</span>
                            <span>${formatNumber(value)} /
                                  ${formatNumber(title.target)}</span>
                        </div>

                        ${unlocked ? action(
                            equipped ? "EQUIPPED" : "EQUIP TITLE",
                            "equip-title",
                            title.id,
                            equipped ? "secondary full" : "primary full"
                        ) : `<div class="locked-label">LOCKED</div>`}

                    </article>
                `;
            }).join("")}
        `;
    }


    /* =====================================================
       13. CORE ATTRIBUTE WINDOW
       ===================================================== */

    function renderAttributes() {
        return `
            ${radarChart(true)}

            ${ATTRIBUTE_KEYS.map(key => {
                const p = attributeProgress(key);

                return `
                    <div class="attribute-detail">

                        <div class="split">
                            <div>
                                <span class="attribute-code">${key}</span>
                                ${ATTRIBUTES[key]}
                            </div>
                            <strong>Lv. ${p.level}</strong>
                        </div>

                        ${progress(p.xp, p.required)}

                        <div class="split small muted">
                            <span>${formatNumber(p.total)} total XP</span>
                            <span>${formatNumber(p.xp)} /
                                  ${formatNumber(p.required)} XP</span>
                        </div>

                    </div>
                `;
            }).join("")}

            ${section("ATTRIBUTE SOURCES",
                activeEvents()
                    .filter(e => Object.values(e.attributes || {})
                        .some(v => v > 0))
                    .slice(-15)
                    .reverse()
                    .map(e => `
                        <div class="history-row">
                            <div>
                                <strong>${esc(e.name)}</strong>
                                <span class="muted small">${esc(e.date)}</span>
                            </div>
                            <span class="accent">
                                ${Object.entries(e.attributes)
                                    .filter(([, v]) => v > 0)
                                    .map(([k, v]) => `${k} +${v}`)
                                    .join(" · ")}
                            </span>
                        </div>
                    `).join("") ||
                empty("Attributes develop through activities and skills.")
            )}

            ${action(
                "ATTRIBUTE PROGRESSION RULES",
                "edit-attribute-progression",
                "",
                "secondary full"
            )}
        `;
    }


    /* =====================================================
       14. PERSONAL STATISTICS WINDOW
       ===================================================== */

    function renderStatistics() {
        tabs([
            { id: "record", label: "Daily Record" },
            { id: "library", label: "Library" },
            { id: "history", label: "History" }
        ], "record");

        if (UI.tab === "library") {
            return `
                ${action("+ CREATE STATISTIC", "edit-stat", "", "primary full")}

                ${state.statistics.map(stat => `
                    <div class="detail-card">
                        <div class="split">
                            <div>
                                <h3>${esc(stat.name)}</h3>
                                <div class="muted small">
                                    ${esc(stat.category || "General")}
                                    · ${esc(stat.unit || "No unit")}
                                </div>
                            </div>
                            ${iconAction("✎", "edit-stat", stat.id)}
                        </div>

                        ${row("Input type", stat.type || "number")}
                        ${row("Dashboard", stat.dashboard ? "Visible" : "Hidden")}
                        ${row("Status", stat.archived ? "Archived" : "Active")}

                        ${action(
                            stat.archived ? "RESTORE" : "ARCHIVE",
                            "archive-stat",
                            stat.id,
                            "secondary"
                        )}
                    </div>
                `).join("")}
            `;
        }

        if (UI.tab === "history") {
            return state.statistics.map(stat => {
                const logs = Object.entries(
                    state.statLogs[stat.id] || {}
                ).sort(([a], [b]) => a.localeCompare(b));

                const numeric = logs.filter(([, value]) =>
                    value !== "" && Number.isFinite(Number(value))
                );

                return section(stat.name, `
                    ${stat.type === "number" && numeric.length
                        ? lineChart(
                            numeric.map(([, v]) => Number(v)),
                            numeric.map(([d]) => d)
                        )
                        : ""
                    }

                    ${logs.slice(-15).reverse().map(([date, value]) =>
                        row(date, `${value} ${stat.unit || ""}`)
                    ).join("") || empty("No entries")}
                `);
            }).join("") || empty("No statistics created.");
        }

        const groups = {};

        state.statistics
            .filter(s => !s.archived)
            .forEach(stat => {
                const category = stat.category || "General";
                (groups[category] ||= []).push(stat);
            });

        return `
            <div class="date-navigation">
                ${iconAction("‹", "record-date", "-1")}
                <strong>${esc(readableDate(UI.selectedDate))}</strong>
                ${iconAction("›", "record-date", "1")}
            </div>

            ${Object.entries(groups).map(([category, stats]) =>
                section(category.toUpperCase(),
                    stats.map(stat => {
                        const value =
                            state.statLogs[stat.id]?.[UI.selectedDate] ?? "";

                        return `
                            <div class="stat-input-row">

                                <label for="stat-${esc(stat.id)}">
                                    ${esc(stat.name)}
                                </label>

                                <input id="stat-${esc(stat.id)}"
                                       data-stat="${esc(stat.id)}"
                                       type="${stat.type === "number"
                                            ? "number"
                                            : "text"}"
                                       step="any"
                                       value="${esc(value)}"
                                       placeholder="—">

                                <span class="muted small">
                                    ${esc(stat.unit || "")}
                                </span>

                            </div>

                            ${stat.target > 0 &&
                              stat.type === "number" &&
                              value !== ""
                                ? progress(number(value), stat.target)
                                : ""}
                        `;
                    }).join("")
                )
            ).join("") || empty("Create any statistic you want to track.")}

            ${action("+ ADD STATISTIC", "edit-stat", "", "primary full")}
        `;
    }


    /* =====================================================
       15. SKILL WINDOW
       ===================================================== */

    function renderSkills() {
        return `
            <div class="section-toolbar">
                <span>${state.skills.filter(s => !s.archived).length} skills</span>
                ${action("+ CREATE", "edit-skill", "", "primary")}
            </div>

            ${state.skills.filter(s => !s.archived).map(skill => {
                const p = skillProgress(skill);

                const attrs = Object.entries(
                    skill.attributeRewards || {}
                ).filter(([, v]) => v > 0)
                 .map(([k]) => k);

                return `
                    <article class="skill-card">

                        <div class="split">
                            <div>
                                <h3>${esc(skill.name)}</h3>
                                <span class="muted small">
                                    ${esc(skill.category || "General")}
                                    ${attrs.length ? " · " + attrs.join(" · ") : ""}
                                </span>
                            </div>

                            <div class="skill-level">Lv. ${p.level}</div>
                        </div>

                        ${progress(p.xp, p.required)}

                        <div class="split small muted">
                            <span>${formatNumber(p.total)} total XP</span>
                            <span>${formatNumber(p.xp)} /
                                  ${formatNumber(p.required)} XP</span>
                        </div>

                        <div class="button-row">
                            ${action("+ EXPERIENCE", "skill-xp", skill.id, "primary")}
                            ${action("HISTORY", "skill-history", skill.id, "secondary")}
                            ${action("EDIT", "edit-skill", skill.id, "secondary")}
                        </div>

                    </article>
                `;
            }).join("") || empty("Your skill library is empty.")}

            ${state.skills.some(s => s.archived) ? section(
                "ARCHIVED SKILLS",
                state.skills.filter(s => s.archived).map(s => `
                    <div class="detail-row">
                        <span>${esc(s.name)}</span>
                        ${action("RESTORE", "restore-skill", s.id, "secondary")}
                    </div>
                `).join("")
            ) : ""}
        `;
    }


    /* =====================================================
       16. HABIT WINDOW
       ===================================================== */

    function renderHabits() {
        tabs([
            { id: "today", label: "Today" },
            { id: "matrix", label: "Matrix" },
            { id: "manage", label: "Manage" }
        ], "today");

        const habits = state.habits.filter(h => !h.archived);

        if (UI.tab === "manage") {
            return `
                ${action("+ CREATE HABIT", "edit-habit", "", "primary full")}

                ${state.habits.map(h => `
                    <div class="detail-card">
                        <div class="split">
                            <h3>${esc(h.name)}</h3>
                            ${iconAction("✎", "edit-habit", h.id)}
                        </div>
                        ${row("Schedule", h.frequency)}
                        ${row("Target", `${h.target} ${h.unit || ""}`)}
                        ${row("Status", h.archived ? "Archived" : "Active")}
                        ${action(
                            h.archived ? "RESTORE" : "ARCHIVE",
                            "archive-habit",
                            h.id,
                            "secondary"
                        )}
                    </div>
                `).join("")}
            `;
        }

        if (UI.tab === "matrix") {
            const date = UI.calendarDate;

            const days = new Date(
                date.getFullYear(),
                date.getMonth() + 1,
                0
            ).getDate();

            const dates = Array.from({ length: days }, (_, i) =>
                dateKey(new Date(
                    date.getFullYear(),
                    date.getMonth(),
                    i + 1
                ))
            );

            return `
                ${monthNavigation()}

                ${habits.map(habit => {
                    const scheduled = dates.filter(d =>
                        d <= today() && habitScheduled(habit, d)
                    );

                    const completed = scheduled.filter(
                        d => habitComplete(habit, d)
                    ).length;

                    return section(habit.name, `
                        <div class="habit-month-grid">

                            ${dates.map((d, i) => `
                                <button class="habit-day
                                    ${habitComplete(habit, d) ? "complete" : ""}
                                    ${!habitScheduled(habit, d) ? "rest" : ""}
                                    ${d > today() ? "future" : ""}"
                                    data-action="habit-day"
                                    data-id="${esc(habit.id)}"
                                    data-date="${d}">
                                    ${i + 1}
                                </button>
                            `).join("")}

                        </div>

                        <div class="split small muted">
                            <span>${completed}/${scheduled.length} completed</span>
                            <span>${habitStreak(habit)} streak</span>
                        </div>
                    `);
                }).join("") || empty("No habits created.")}
            `;
        }

        return `
            <div class="date-navigation">
                ${iconAction("‹", "record-date", "-1")}
                <strong>${esc(readableDate(UI.selectedDate))}</strong>
                ${iconAction("›", "record-date", "1")}
            </div>

            ${habits.filter(h =>
                habitScheduled(h, UI.selectedDate)
            ).map(habit => {
                const value = habitValue(habit, UI.selectedDate);
                const done = habitComplete(habit, UI.selectedDate);

                return `
                    <article class="habit-card ${done ? "completed" : ""}">

                        <div class="split">

                            <div>
                                <h3>${esc(habit.name)}</h3>
                                <span class="muted small">
                                    ${habitStreak(habit)} consecutive completions
                                </span>
                            </div>

                            ${iconAction(
                                done ? "✓" : "○",
                                "toggle-habit",
                                habit.id
                            )}

                        </div>

                        ${progress(value, habit.target)}

                        <div class="split small">
                            <span>${value} / ${habit.target}
                                  ${esc(habit.unit || "")}</span>

                            ${action(
                                "LOG PROGRESS",
                                "habit-day",
                                habit.id,
                                "secondary"
                            )}
                        </div>

                    </article>
                `;
            }).join("") || empty("No habits scheduled for this date.")}

            ${action("+ CREATE HABIT", "edit-habit", "", "primary full")}
        `;
    }


    /* =====================================================
       17. QUEST WINDOW
       ===================================================== */

    function rewardPreview(rewards = {}) {
        const r = normalizeRewards(rewards);
        const parts = [];

        if (r.xp) parts.push(`+${r.xp} XP`);
        if (r.money) parts.push(`+${money(r.money)}`);

        for (const [key, value] of Object.entries(r.attributes)) {
            if (value) parts.push(`${key} +${value}`);
        }

        return `<div class="reward-preview">
            ${esc(parts.join(" · ") || "No configured reward")}
        </div>`;
    }

    function renderQuests() {
        tabs([
            { id: "fixed", label: "Fixed" },
            { id: "daily", label: "Daily" },
            { id: "weekly", label: "Weekly" },
            { id: "side", label: "Side" },
            { id: "challenges", label: "Challenges" },
            { id: "pools", label: "Pools" },
            { id: "history", label: "History" }
        ], "fixed");

        if (UI.tab === "fixed") {
            const tasks = fixedTasks();

            return `
                <div class="section-toolbar">
                    <span>Resets every day at midnight</span>
                    ${action("+ ADD", "edit-fixed", "", "primary")}
                </div>

                <div class="quest-card completed">
                    <div class="split">
                        <h3>Daily System Login</h3>
                        <span class="accent">✓</span>
                    </div>
                    ${rewardPreview(state.settings.loginRewards)}
                    <span class="muted small">Automatically recorded</span>
                </div>

                ${tasks.map(task => {
                    const done = !!eventByKey(
                        `fixed:${task.id}:${today()}`
                    );

                    return `
                        <div class="quest-card ${done ? "completed" : ""}">

                            <div class="split">
                                <h3>${esc(task.name)}</h3>
                                ${iconAction(
                                    done ? "✓" : "○",
                                    "toggle-fixed",
                                    task.id
                                )}
                            </div>

                            <p>${esc(task.description || "")}</p>

                            ${rewardPreview(task.rewards)}

                            ${action("EDIT", "edit-fixed", task.id, "secondary")}

                        </div>
                    `;
                }).join("") || empty("No fixed daily tasks configured.")}
            `;
        }

        if (UI.tab === "pools") {
            return renderQuestPools();
        }

        if (UI.tab === "challenges") {
            return renderChallenges();
        }

        if (UI.tab === "history") {
            return state.batches.slice().reverse().map(batch =>
                section(
                    `${batch.pool.toUpperCase()} · ${batch.createdDate}`,
                    batch.quests.map(q =>
                        row(q.name, q.status.toUpperCase())
                    ).join("")
                )
            ).join("") || empty("No quest history.");
        }

        const pool = UI.tab;
        const batch = currentBatch(pool);

        const completed = batch?.quests.filter(
            q => q.status === "completed"
        ).length || 0;

        return `
            <div class="quest-generator">

                <div class="eyebrow">
                    ${esc(pool.toUpperCase())} QUEST GENERATOR
                </div>

                ${canDraw(pool) ? `
                    ${wheelHTML(pool)}

                    <div class="center muted small">
                        ${eligibleQuests(pool).length} eligible quests
                        · 3 per draw
                    </div>

                    <button class="button primary full"
                            data-action="spin"
                            data-id="${pool}"
                            ${UI.wheelBusy ||
                              eligibleQuests(pool).length < 3
                                ? "disabled" : ""}>
                        ${UI.wheelBusy ? "GENERATING..." : "SPIN QUEST WHEEL"}
                    </button>
                ` : `
                    <div class="center muted small">
                        ${pool === "side"
                            ? "Clear all three quests to unlock another draw."
                            : "Quest selection locked until the next reset."}
                    </div>
                `}

            </div>

            ${batch ? `
                <div class="section-heading">
                    ACTIVE QUESTS · ${completed}/${batch.quests.length}
                </div>

                ${batch.quests.map(quest => `
                    <article class="quest-card
                                    ${quest.status === "completed"
                                        ? "completed" : ""}">

                        <div class="split">
                            <h3>${esc(quest.name)}</h3>
                            <span class="quest-status">
                                ${esc(quest.status.toUpperCase())}
                            </span>
                        </div>

                        <p>${esc(quest.description || "")}</p>

                        ${rewardPreview(quest.rewards)}

                        ${quest.status === "active"
                            ? action(
                                "COMPLETE QUEST",
                                "complete-quest",
                                quest.id,
                                "primary full"
                            )
                            : quest.status === "completed"
                                ? action(
                                    "UNDO COMPLETION",
                                    "undo-quest",
                                    quest.id,
                                    "secondary full"
                                )
                                : ""
                        }

                    </article>
                `).join("")}
            ` : ""}

            ${action("MANAGE QUEST POOL", "manage-pool", pool, "secondary full")}
        `;
    }

    function renderQuestPools() {
        const pool = UI.questPool;

        return `
            <div class="segmented-control">
                ${POOLS.map(p => `
                    <button class="${p === pool ? "active" : ""}"
                            data-action="pool-select"
                            data-id="${p}">
                        ${p.toUpperCase()}
                    </button>
                `).join("")}
            </div>

            <div class="section-toolbar">
                <span>${state.questPools[pool].length} templates</span>
                ${action("+ CREATE", "edit-template", "", "primary")}
            </div>

            ${state.questPools[pool].map(q => `
                <div class="detail-card">

                    <div class="split">
                        <h3>${esc(q.name)}</h3>
                        ${iconAction("✎", "edit-template", q.id)}
                    </div>

                    <p>${esc(q.description || "")}</p>

                    ${rewardPreview(q.rewards)}

                    <div class="split small muted">
                        <span>Weight: ${q.weight || 1}</span>
                        <span>Cooldown: ${q.cooldown || 0} days</span>
                    </div>

                    ${action(
                        q.archived ? "RESTORE" : "ARCHIVE",
                        "archive-template",
                        q.id,
                        "secondary"
                    )}

                </div>
            `).join("") || empty("Add at least three quest templates.")}
        `;
    }

    function renderChallenges() {
        return `
            ${action("+ CREATE CHALLENGE", "edit-challenge", "", "primary full")}

            ${state.challenges.map(c => `
                <article class="challenge-card ${esc(c.status)}">

                    <div class="split">
                        <span class="eyebrow">${esc(c.type.toUpperCase())}</span>
                        ${iconAction("✎", "edit-challenge", c.id)}
                    </div>

                    <h2>${esc(c.name)}</h2>

                    <p>${esc(c.description || "")}</p>

                    ${c.status === "active" ? `
                        <div class="countdown"
                             data-countdown="${esc(c.end || "")}">
                            ${c.end
                                ? duration(new Date(c.end) - Date.now())
                                : "NO DEADLINE"}
                        </div>
                    ` : `
                        <div class="center accent">
                            ${esc(c.status.toUpperCase())}
                        </div>
                    `}

                    ${progress(c.progress, c.target)}

                    ${row(
                        "Progress",
                        `${c.progress} / ${c.target} ${c.unit || ""}`
                    )}

                    ${rewardPreview(c.rewards)}

                    ${c.status === "active" ? action(
                        "UPDATE PROGRESS",
                        "challenge-progress",
                        c.id,
                        "primary full"
                    ) : ""}

                </article>
            `).join("") || empty("No challenges created.")}
        `;
    }


    /* =====================================================
       18. STREAK AND EFFECT WINDOWS
       ===================================================== */

    function renderStreaks() {
        const streak = getStreak();

        return `
            <div class="hero-status">
                <div class="eyebrow">CURRENT STREAK</div>
                <div class="hero-level">${streak}</div>
                <div class="muted">CONSECUTIVE DAYS</div>
                <h2 class="accent">×${streakMultiplier().toFixed(2)} XP</h2>
            </div>

            ${row("Longest streak", `${longestStreak()} days`)}
            ${row("Requirement", state.settings.streakRule)}

            ${section("MULTIPLIER MILESTONES",
                state.settings.streakMilestones
                    .slice()
                    .sort((a, b) => a.days - b.days)
                    .map(m => `
                        <div class="detail-row">
                            <span>${streak >= m.days ? "✓" : "◇"}
                                  ${m.days} days</span>
                            <strong>×${number(m.multiplier).toFixed(2)}</strong>
                        </div>
                    `).join("")
            )}

            ${section("HABIT STREAKS",
                state.habits.filter(h => !h.archived)
                    .map(h => row(h.name, `${habitStreak(h)} completions`))
                    .join("") || empty("No habits.")
            )}

            ${action("CONFIGURE STREAKS", "edit-streaks", "", "primary full")}
        `;
    }

    function renderEffects() {
        tabs([
            { id: "active", label: "Active" },
            { id: "library", label: "Library" }
        ], "active");

        if (UI.tab === "library") {
            return `
                ${action("+ CREATE EFFECT", "edit-effect", "", "primary full")}

                ${state.effects.map(e => `
                    <div class="effect-card ${esc(e.type)}">

                        <div class="split">
                            <h3>${esc(e.name)}</h3>
                            ${iconAction("✎", "edit-effect", e.id)}
                        </div>

                        ${row(
                            "Modifier",
                            `${e.modifier > 0 ? "+" : ""}${e.modifier}% ${e.target}`
                        )}

                        ${row("Trigger", e.trigger)}
                        ${row("Duration", e.hours ? `${e.hours} h` : "Permanent")}

                        ${action("ACTIVATE", "activate-effect", e.id, "secondary")}

                    </div>
                `).join("") || empty("Create your own buffs and debuffs.")}
            `;
        }

        const title = equippedTitle();

        return `
            ${title ? section("PASSIVE TITLE BONUS", `
                <div class="effect-card buff">
                    <h3>${esc(title.name)}</h3>
                    <div class="accent">
                        +${title.bonusPercent}% ${esc(title.bonusTarget)}
                    </div>
                </div>
            `) : ""}

            ${["buff", "debuff", "neutral"].map(type =>
                section(type.toUpperCase() + "S",
                    activeEffects().filter(e => e.type === type)
                        .map(e => `
                            <div class="effect-card ${type}">

                                <div class="split">
                                    <h3>${esc(e.name)}</h3>
                                    ${iconAction("×", "remove-effect", e.id)}
                                </div>

                                <div class="split">
                                    <span>
                                        ${e.modifier > 0 ? "+" : ""}
                                        ${e.modifier}% ${esc(e.target)}
                                    </span>

                                    <span class="muted small"
                                          data-expiry="${e.expires || ""}">
                                        ${e.expires
                                            ? duration(e.expires - Date.now())
                                            : "Permanent"}
                                    </span>
                                </div>

                            </div>
                        `).join("") || empty(`No active ${type}s`)
                )
            ).join("")}
        `;
    }


    /* =====================================================
       19. TREASURY WINDOW
       ===================================================== */

    function renderTreasury() {
        tabs([
            { id: "balance", label: "Balance" },
            { id: "history", label: "History" },
            { id: "goals", label: "Goals" },
            { id: "rules", label: "Rules" }
        ], "balance");

        if (UI.tab === "rules") {
            return `
                ${row("Currency", state.settings.currency)}
                ${row("Starting balance", money(state.settings.startingBalance))}
                ${row("Daily login reward", money(state.settings.loginRewards.money))}
                ${row("Daily limit", state.settings.dailyLimit
                    ? money(state.settings.dailyLimit) : "Unlimited")}
                ${row("Weekly limit", state.settings.weeklyLimit
                    ? money(state.settings.weeklyLimit) : "Unlimited")}
                ${row("Monthly limit", state.settings.monthlyLimit
                    ? money(state.settings.monthlyLimit) : "Unlimited")}
                ${row("Money multipliers", state.settings.moneyMultipliers
                    ? "Enabled" : "Disabled")}

                ${action("EDIT BUDGET RULES", "edit-treasury", "", "primary full")}

                <p class="muted small">
                    This is a manually funded reward allowance.
                    No actual money is created or transferred.
                </p>
            `;
        }

        if (UI.tab === "history") {
            const records = [
                ...activeEvents()
                    .filter(e => e.money !== 0)
                    .map(e => ({
                        name: e.name,
                        amount: e.money,
                        date: e.date,
                        timestamp: e.timestamp
                    })),
                ...state.transactions
            ].sort((a, b) => b.timestamp - a.timestamp);

            return records.map(t => `
                <div class="history-row">
                    <div>
                        <strong>${esc(t.name)}</strong>
                        <div class="muted small">${esc(t.date)}</div>
                    </div>
                    <strong class="${t.amount < 0 ? "negative" : "accent"}">
                        ${t.amount > 0 ? "+" : ""}${esc(money(t.amount))}
                    </strong>
                </div>
            `).join("") || empty("No transactions yet.");
        }

        if (UI.tab === "goals") {
            const allocated = state.goals.reduce(
                (sum, g) => sum + number(g.allocated), 0
            );

            return `
                ${metric("Unallocated balance", money(currentBalance() - allocated))}

                ${action("+ CREATE GOAL", "edit-goal", "", "primary full")}

                ${state.goals.map(g => `
                    <div class="detail-card">

                        <div class="split">
                            <h3>${esc(g.name)}</h3>
                            ${iconAction("✎", "edit-goal", g.id)}
                        </div>

                        ${progress(g.allocated, g.target)}

                        ${row(
                            "Reserved",
                            `${money(g.allocated)} / ${money(g.target)}`
                        )}

                    </div>
                `).join("")}
            `;
        }

        const earned = eventTotal("money");
        const month = earnedBetween(monthStart());
        const limit = state.settings.monthlyLimit;

        return `
            <div class="hero-status">
                <div class="eyebrow">AVAILABLE REWARD BUDGET</div>
                <div class="hero-balance">${esc(money(currentBalance()))}</div>
                <div class="accent">
                    +${esc(money(earnedBetween(today())))} earned today
                </div>
            </div>

            <div class="metric-grid">
                ${metric("Total earned", money(earned))}
                ${metric("Total spent", money(totalSpent()))}
                ${metric("This month", money(month))}
                ${metric("This week", money(earnedBetween(weekStart())))}
            </div>

            ${limit > 0 ? section("MONTHLY LIMIT", `
                ${progress(month, limit)}
                ${row("Earned", `${money(month)} / ${money(limit)}`)}
            `) : ""}

            <div class="button-row">
                ${action("RECORD SPENDING", "spending", "", "primary")}
                ${action("ADJUST BALANCE", "adjustment", "", "secondary")}
            </div>

            ${section("RECENT TRANSACTIONS",
                [
                    ...activeEvents().filter(e => e.money > 0)
                        .map(e => ({
                            name: e.name,
                            amount: e.money,
                            timestamp: e.timestamp
                        })),
                    ...state.transactions
                ].sort((a, b) => b.timestamp - a.timestamp)
                 .slice(0, 6)
                 .map(t => row(
                     t.name,
                     `${t.amount > 0 ? "+" : ""}${money(t.amount)}`
                 )).join("") || empty("No transactions.")
            )}
        `;
    }


    /* =====================================================
       20. CALENDAR WINDOW
       ===================================================== */

    function monthNavigation() {
        return `
            <div class="date-navigation">

                ${iconAction("‹", "calendar-month", "-1")}

                <strong>
                    ${esc(UI.calendarDate.toLocaleDateString(undefined, {
                        month: "long",
                        year: "numeric"
                    }))}
                </strong>

                ${iconAction("›", "calendar-month", "1")}

            </div>
        `;
    }

    function renderCalendar() {
        const date = UI.selectedDate;

        const events = activeEvents().filter(e => e.date === date);

        return `
            <div class="calendar-clock">
                <strong id="expanded-clock">
                    ${new Date().toLocaleTimeString()}
                </strong>
                <span class="muted">${esc(readableDate(today()))}</span>
            </div>

            ${monthNavigation()}

            ${calendarHTML(UI.calendarDate)}

            ${section(readableDate(date), `

                <div class="metric-grid">
                    ${metric("Experience", `+${eventTotal("xp", e => e.date === date)}`)}
                    ${metric("Rewards", money(earnedBetween(date, date)))}
                    ${metric("Activities", events.length)}
                    ${metric("Login", state.loginDays.includes(date) ? "Recorded" : "—")}
                </div>

                ${events.map(e => `
                    <div class="history-row">
                        <div>
                            <strong>${esc(e.name)}</strong>
                            <span class="muted small">${esc(e.type)}</span>
                        </div>
                        <span class="accent small">${esc(rewardSummary(e))}</span>
                    </div>
                `).join("") || empty("No recorded activities.")}

            `)}

            ${section("PERSONAL STATISTICS",
                state.statistics.map(s => {
                    const value = state.statLogs[s.id]?.[date];

                    return value !== undefined
                        ? row(s.name, `${value} ${s.unit || ""}`)
                        : "";
                }).join("") || empty("No entries.")
            )}

            ${section("DAILY NOTES", `
                <textarea id="daily-note"
                          rows="5"
                          placeholder="Personal notes...">${esc(
                              state.notes[date] || ""
                          )}</textarea>

                ${action("SAVE NOTE", "save-note", "", "primary full")}
            `)}

            <div class="button-row">
                ${action("EDIT STATISTICS", "calendar-statistics", "", "secondary")}
                ${action("EDIT HABITS", "calendar-habits", "", "secondary")}
            </div>
        `;
    }


    /* =====================================================
       21. ANALYTICS WINDOW
       ===================================================== */

    function analyticsDates() {
        const end = today();

        switch (UI.analyticsRange) {
            case "week":
                return dateRange(shiftDate(end, -6), end);

            case "year":
                return dateRange(`${end.slice(0, 4)}-01-01`, end);

            case "all":
                return dateRange(state.createdDate || end, end);

            default:
                return dateRange(monthStart(end), end);
        }
    }

    function renderAnalytics() {
        tabs([
            { id: "overview", label: "Overview" },
            { id: "progression", label: "Progression" },
            { id: "quests", label: "Quests" },
            { id: "habits", label: "Habits" },
            { id: "money", label: "Treasury" }
        ], "overview");

        const dates = analyticsDates();
        const start = dates[0] || today();

        const events = activeEvents().filter(e =>
            e.date >= start && e.date <= today()
        );

        const selector = `
            <div class="segmented-control">
                ${["week", "month", "year", "all"].map(range => `
                    <button class="${range === UI.analyticsRange ? "active" : ""}"
                            data-action="analytics-range"
                            data-id="${range}">
                        ${range.toUpperCase()}
                    </button>
                `).join("")}
            </div>
        `;

        if (UI.tab === "money") {
            return selector + `
                <div class="metric-grid">
                    ${metric("Earned", money(earnedBetween(start)))}
                    ${metric("Spent", money(
                        state.transactions
                            .filter(t =>
                                t.type === "spending" &&
                                t.date >= start
                            )
                            .reduce((sum, t) => sum - t.amount, 0)
                    ))}
                </div>

                ${section("DAILY EARNINGS", lineChart(
                    dates.map(d => eventTotal("money", e => e.date === d) / 100),
                    dates
                ))}

                ${section("DAILY SPENDING", lineChart(
                    dates.map(d => state.transactions
                        .filter(t => t.date === d && t.type === "spending")
                        .reduce((sum, t) => sum - t.amount / 100, 0)),
                    dates
                ))}
            `;
        }

        if (UI.tab === "progression") {
            return selector + `
                ${section("SYSTEM EXPERIENCE", lineChart(
                    dates.map(d => eventTotal("xp", e => e.date === d)),
                    dates
                ))}

                ${section("CORE ATTRIBUTES", radarChart(true))}

                ${state.skills.map(skill => section(skill.name,
                    lineChart(
                        dates.map(d => activeEvents()
                            .filter(e => e.date === d)
                            .reduce((sum, e) =>
                                sum + number(e.skills?.[skill.id]), 0
                            )),
                        dates
                    )
                )).join("")}
            `;
        }

        if (UI.tab === "quests") {
            return selector + POOLS.map(pool => {
                const quests = state.batches
                    .filter(b => b.pool === pool && b.createdDate >= start)
                    .flatMap(b => b.quests);

                const done = quests.filter(q =>
                    q.status === "completed"
                ).length;

                const expired = quests.filter(q =>
                    q.status === "expired"
                ).length;

                return section(pool.toUpperCase(), `
                    ${progress(done, quests.length)}
                    ${row("Assigned", quests.length)}
                    ${row("Completed", done)}
                    ${row("Expired", expired)}
                    ${row("Completion rate", quests.length
                        ? `${Math.round(done / quests.length * 100)}%`
                        : "—")}
                `);
            }).join("");
        }

        if (UI.tab === "habits") {
            return selector + state.habits.map(habit => {
                const scheduled = dates.filter(d =>
                    habitScheduled(habit, d)
                );

                const done = scheduled.filter(d =>
                    habitComplete(habit, d)
                ).length;

                return section(habit.name, `
                    ${progress(done, scheduled.length)}
                    ${row("Completed", `${done} / ${scheduled.length}`)}
                    ${row("Current streak", habitStreak(habit))}
                `);
            }).join("");
        }

        return selector + `
            <div class="metric-grid">
                ${metric("Experience", formatNumber(
                    events.reduce((sum, e) => sum + e.xp, 0)
                ))}
                ${metric("Rewards", money(earnedBetween(start)))}
                ${metric("Activities", events.length)}
                ${metric("Current streak", `${getStreak()} days`)}
            </div>

            ${section("EXPERIENCE HISTORY", lineChart(
                dates.map(d => eventTotal("xp", e => e.date === d)),
                dates
            ))}

            ${section("ACTIVITY DISTRIBUTION",
                ["login", "fixed", "daily", "weekly", "side",
                 "habit", "challenge", "timed", "skill"]
                    .map(type => {
                        const count = events.filter(e => e.type === type).length;

                        return `
                            <div class="analytics-bar">
                                ${row(type.toUpperCase(), count)}
                                ${progress(count, events.length)}
                            </div>
                        `;
                    }).join("")
            )}
        `;
    }


    /* =====================================================
       22. SETTINGS WINDOW
       ===================================================== */

    function renderSettings() {
        return `
            ${section("PROGRESSION", `
                ${action("SYSTEM LEVEL CURVE", "edit-progression", "", "secondary full")}
                ${action("ATTRIBUTE LEVEL CURVE", "edit-attribute-progression", "", "secondary full")}
                ${action("STREAK RULES", "edit-streaks", "", "secondary full")}
            `)}

            ${section("ECONOMY", `
                ${action("CURRENCY & REWARD RULES", "edit-treasury", "", "secondary full")}
            `)}

            ${section("APPEARANCE", `
                ${action("INTERFACE CONFIGURATION", "edit-appearance", "", "secondary full")}
            `)}

            ${section("DATABASE", `
                ${row("Created", state.createdDate)}
                ${row("Reward records", state.events.length)}
                ${row("Quest batches", state.batches.length)}
                ${row("Skills", state.skills.length)}

                ${action("EXPORT BACKUP", "export", "", "primary full")}
                ${action("IMPORT BACKUP", "import", "", "secondary full")}
                ${action("RESET ALL DATA", "reset", "", "danger full")}
            `)}

            <div class="system-information">
                SYSTEM V1.0<br>
                Personal Progression Interface<br>
                Local browser database
            </div>
        `;
    }


    /* =====================================================
       23. GENERIC EDITOR SYSTEM
       ===================================================== */

    function field(name, label, value = "", type = "text", options = {}) {
        return `
            <label class="form-field">
                <span>${esc(label)}</span>
                <input name="${esc(name)}"
                       type="${esc(type)}"
                       value="${esc(value ?? "")}"
                       ${options.required ? "required" : ""}
                       ${options.min !== undefined ? `min="${options.min}"` : ""}
                       ${options.max !== undefined ? `max="${options.max}"` : ""}
                       ${type === "number" ? `step="${options.step || "any"}"` : ""}
                       ${options.placeholder
                            ? `placeholder="${esc(options.placeholder)}"`
                            : ""}>
            </label>
        `;
    }

    function selectField(name, label, value, options) {
        return `
            <label class="form-field">
                <span>${esc(label)}</span>
                <select name="${esc(name)}">
                    ${options.map(option => {
                        const [v, text] = Array.isArray(option)
                            ? option
                            : [option, option];

                        return `
                            <option value="${esc(v)}"
                                    ${String(v) === String(value)
                                        ? "selected" : ""}>
                                ${esc(text)}
                            </option>
                        `;
                    }).join("")}
                </select>
            </label>
        `;
    }

    function textArea(name, label, value = "") {
        return `
            <label class="form-field">
                <span>${esc(label)}</span>
                <textarea name="${esc(name)}"
                          rows="3">${esc(value)}</textarea>
            </label>
        `;
    }

    function checkField(name, label, checked = false) {
        return `
            <label class="checkbox-field">
                <input type="checkbox"
                       name="${esc(name)}"
                       ${checked ? "checked" : ""}>
                <span>${esc(label)}</span>
            </label>
        `;
    }

    function editor(title, html, callback) {
        UI.editorCallback = callback;

        $("editor-title").textContent = title;
        $("editor-content").innerHTML = html;

        $("editor-overlay").hidden = false;
        $("editor-overlay").setAttribute("aria-hidden", "false");

        $("editor-content").scrollTop = 0;

        requestAnimationFrame(() => {
            $("editor-overlay").classList.add("visible");
        });
    }

    function closeEditor() {
        UI.editorCallback = null;

        $("editor-overlay").classList.remove("visible");
        $("editor-overlay").setAttribute("aria-hidden", "true");
        $("editor-overlay").hidden = true;
    }

    function formObject(form) {
        return Object.fromEntries(new FormData(form).entries());
    }

    function upsert(collection, object) {
        const index = collection.findIndex(o => o.id === object.id);

        if (index >= 0) {
            collection[index] = object;
        } else {
            collection.push(object);
        }
    }

    function rewardFields(rewards = {}) {
        const r = normalizeRewards(rewards);

        return `
            <div class="form-section-heading">COMPLETION REWARDS</div>

            <div class="form-grid">
                ${field("rewardXP", "System XP", r.xp, "number", { min: 0 })}
                ${field("rewardMoney", `Money (${state.settings.currency})`,
                    r.money / 100, "number", { min: 0, step: ".01" })}
            </div>

            <div class="form-section-heading">ATTRIBUTE EXPERIENCE</div>

            <div class="form-grid">
                ${ATTRIBUTE_KEYS.map(key =>
                    field(
                        `attribute_${key}`,
                        key,
                        r.attributes[key],
                        "number",
                        { min: 0 }
                    )
                ).join("")}
            </div>

            ${state.skills.length ? `
                <div class="form-section-heading">SKILL EXPERIENCE</div>

                <div class="form-grid">
                    ${state.skills.filter(s => !s.archived).map(skill =>
                        field(
                            `skill_${skill.id}`,
                            skill.name,
                            r.skills[skill.id] || 0,
                            "number",
                            { min: 0 }
                        )
                    ).join("")}
                </div>
            ` : ""}

            ${state.effects.length ? `
                <div class="form-section-heading">COMPLETION EFFECTS</div>

                ${state.effects.map(effect =>
                    checkField(
                        `effect_${effect.id}`,
                        effect.name,
                        r.effects.includes(effect.id)
                    )
                ).join("")}
            ` : ""}
        `;
    }

    function readRewards(form) {
        const rewards = {
            xp: positive(form.rewardXP),
            money: Math.max(0, cents(form.rewardMoney)),
            attributes: {},
            skills: {},
            effects: []
        };

        for (const key of ATTRIBUTE_KEYS) {
            rewards.attributes[key] = positive(
                form[`attribute_${key}`]
            );
        }

        for (const skill of state.skills) {
            rewards.skills[skill.id] = positive(
                form[`skill_${skill.id}`]
            );
        }

        for (const effect of state.effects) {
            if (form[`effect_${effect.id}`]) {
                rewards.effects.push(effect.id);
            }
        }

        return rewards;
    }

    function curveFields(config) {
        return `
            ${selectField(
                "curve",
                "Progression curve",
                config.curve || "exponential",
                [
                    ["exponential", "Percentage growth"],
                    ["linear", "Fixed XP increase"],
                    ["custom", "Custom XP thresholds"]
                ]
            )}

            ${field("baseXP", "Base XP requirement",
                config.baseXP || 100, "number", { min: 1 })}

            ${field("growth", "Growth (% or fixed XP)",
                config.growth ?? 10, "number", { min: 0 })}

            ${field("maxLevel", "Maximum level",
                config.maxLevel || 1000, "number", { min: 1, max: 1000 })}

            ${textArea(
                "thresholds",
                "Custom thresholds, separated by commas",
                (config.thresholds || []).join(", ")
            )}
        `;
    }

    function readCurve(form) {
        return {
            curve: form.curve,
            baseXP: Math.max(1, number(form.baseXP, 100)),
            growth: positive(form.growth),
            maxLevel: clamp(integer(form.maxLevel, 1000), 1, 1000),
            thresholds: String(form.thresholds || "")
                .split(",")
                .map(v => Number(v.trim()))
                .filter(v => Number.isFinite(v) && v > 0)
        };
    }


    /* =====================================================
       24. STATISTIC AND SKILL EDITORS
       ===================================================== */

    function editStatistic(id) {
        const old = state.statistics.find(s => s.id === id) || {};

        editor(id ? "EDIT STATISTIC" : "CREATE STATISTIC", `
            ${field("name", "Name", old.name, "text", { required: true })}
            ${field("category", "Category", old.category || "General")}
            ${field("unit", "Unit", old.unit || "")}

            ${selectField("type", "Input type", old.type || "number", [
                ["number", "Number"],
                ["text", "Text"]
            ])}

            ${field("target", "Optional target",
                old.target || 0, "number", { min: 0 })}

            ${checkField(
                "dashboard",
                "Display on main dashboard",
                old.dashboard !== false
            )}

            ${id ? action("DELETE STATISTIC", "delete-stat", id, "danger full") : ""}
        `, form => {
            upsert(state.statistics, {
                ...old,
                id: id || uid(),
                name: form.name.trim(),
                category: form.category.trim() || "General",
                unit: form.unit.trim(),
                type: form.type,
                target: positive(form.target),
                dashboard: !!form.dashboard
            });
        });
    }

    function editSkill(id) {
        const old = state.skills.find(s => s.id === id) || {};

        editor(id ? "EDIT SKILL" : "CREATE SKILL", `
            ${field("name", "Skill name", old.name, "text", { required: true })}
            ${field("category", "Category", old.category || "General")}

            ${field("startLevel", "Starting level",
                old.startLevel || 1, "number", { min: 1, max: 1000 })}

            ${field("startXP", "Starting experience",
                old.startXP || 0, "number", { min: 0 })}

            ${curveFields(old)}

            <div class="form-section-heading">
                ATTRIBUTE XP PER SKILL LEVEL GAINED
            </div>

            <div class="form-grid">
                ${ATTRIBUTE_KEYS.map(key =>
                    field(
                        `attr_${key}`,
                        ATTRIBUTES[key],
                        old.attributeRewards?.[key] || 0,
                        "number",
                        { min: 0 }
                    )
                ).join("")}
            </div>

            ${id ? action("ARCHIVE SKILL", "archive-skill", id, "danger full") : ""}
        `, form => {
            const attributes = {};

            ATTRIBUTE_KEYS.forEach(key => {
                attributes[key] = positive(form[`attr_${key}`]);
            });

            upsert(state.skills, {
                ...old,
                ...readCurve(form),
                id: id || uid(),
                name: form.name.trim(),
                category: form.category.trim(),
                startLevel: clamp(integer(form.startLevel, 1), 1, 1000),
                startXP: positive(form.startXP),
                attributeRewards: attributes
            });
        });
    }

    function addSkillXP(id) {
        const skill = state.skills.find(s => s.id === id);

        if (!skill) return;

        editor(`LOG ${skill.name.toUpperCase()}`, `
            ${field("xp", "Skill experience", 10, "number", { min: 1, required: true })}
            ${field("date", "Date", today(), "date")}
            ${field("name", "Activity description", "Skill practice")}
        `, form => {
            if (form.date > today()) {
                throw new Error("Future experience cannot be recorded.");
            }

            grantReward({
                key: `skill:${uid()}`,
                name: form.name || skill.name,
                type: "skill",
                sourceId: id,
                date: form.date || today(),
                rewards: {
                    skills: { [id]: positive(form.xp) }
                }
            });
        });
    }

    function skillHistory(id) {
        const skill = state.skills.find(s => s.id === id);

        if (!skill) return;

        editor(`${skill.name.toUpperCase()} HISTORY`, `
            ${activeEvents()
                .filter(e => number(e.skills?.[id]) > 0)
                .slice().reverse()
                .map(e => `
                    <div class="history-row">
                        <div>
                            <strong>${esc(e.name)}</strong>
                            <div class="muted small">${esc(e.date)}</div>
                        </div>
                        <span>+${e.skills[id]} XP</span>
                        ${e.type === "skill"
                            ? iconAction("×", "reverse-event", e.id)
                            : ""}
                    </div>
                `).join("") || empty("No experience entries.")}
        `, () => {});
    }


    /* =====================================================
       25. HABIT EDITOR
       ===================================================== */

    function editHabit(id) {
        const old = state.habits.find(h => h.id === id) || {};

        editor(id ? "EDIT HABIT" : "CREATE HABIT", `
            ${field("name", "Habit name", old.name, "text", { required: true })}

            ${selectField("frequency", "Schedule", old.frequency || "daily", [
                ["daily", "Every day"],
                ["weekdays", "Selected weekdays"],
                ["weekly", "Once per week"],
                ["monthly", "Once per month"]
            ])}

            <div class="form-section-heading">SELECTED WEEKDAYS</div>

            <div class="weekday-selector">
                ${["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]
                    .map((day, i) => checkField(
                        `day_${i}`,
                        day,
                        (old.weekdays || [1,2,3,4,5]).includes(i)
                    )).join("")}
            </div>

            ${selectField("weekday", "Weekly scheduled day", old.weekday ?? 1,
                ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"]
                    .map((d, i) => [i, d])
            )}

            ${field("monthDay", "Monthly scheduled day",
                old.monthDay || 1, "number", { min: 1, max: 31 })}

            ${field("target", "Completion target",
                old.target || 1, "number", { min: 1 })}

            ${field("unit", "Unit (pages, minutes, times...)",
                old.unit || "")}

            ${selectField(
                "linkedFixed",
                "Linked fixed daily task",
                old.linkedFixed || "",
                [
                    ["", "None"],
                    ...fixedTasks().map(t => [t.id, t.name])
                ]
            )}

            ${checkField("multiplier", "Apply XP modifiers", old.multiplier !== false)}

            ${rewardFields(old.rewards)}
        `, form => {
            upsert(state.habits, {
                ...old,
                id: id || uid(),
                name: form.name.trim(),
                frequency: form.frequency,
                weekdays: Array.from({ length: 7 }, (_, i) => i)
                    .filter(i => form[`day_${i}`]),
                weekday: integer(form.weekday),
                monthDay: clamp(integer(form.monthDay, 1), 1, 31),
                target: Math.max(1, number(form.target, 1)),
                unit: form.unit.trim(),
                linkedFixed: form.linkedFixed,
                multiplier: !!form.multiplier,
                rewards: readRewards(form),
                createdDate: old.createdDate || today()
            });
        });
    }

    function logHabit(id, date) {
        const habit = state.habits.find(h => h.id === id);

        if (!habit || date > today()) return;

        if (!habitScheduled(habit, date)) {
            notify("Not a scheduled habit day.");
            return;
        }

        editor(habit.name.toUpperCase(), `
            <p class="muted">${esc(readableDate(date))}</p>

            ${field("value", `Progress (${habit.unit || "count"})`,
                habitValue(habit, date),
                "number",
                { min: 0 })}

            ${row("Completion target", habit.target)}
        `, form => {
            setHabitValue(id, date, form.value);
        });
    }


    /* =====================================================
       26. QUEST AND CHALLENGE EDITORS
       ===================================================== */

    function questFields(old) {
        return `
            ${field("name", "Quest name", old.name, "text", { required: true })}
            ${textArea("description", "Description", old.description || "")}
            ${checkField("multiplier", "Apply XP modifiers", old.multiplier !== false)}
            ${rewardFields(old.rewards)}
        `;
    }

    function editFixed(id) {
        const old = state.fixedTasks.find(t => t.id === id) || {};

        editor(id ? "EDIT DAILY TASK" : "CREATE DAILY TASK", `
            ${questFields(old)}

            ${id ? action("ARCHIVE TASK", "archive-fixed", id, "danger full") : ""}
        `, form => {
            upsert(state.fixedTasks, {
                ...old,
                id: id || uid(),
                name: form.name.trim(),
                description: form.description,
                multiplier: !!form.multiplier,
                rewards: readRewards(form)
            });
        });
    }

    function editTemplate(id) {
        const pool = UI.questPool;

        const old = state.questPools[pool].find(q => q.id === id) || {};

        editor(id ? "EDIT QUEST TEMPLATE" : "CREATE QUEST TEMPLATE", `
            ${questFields(old)}

            <div class="form-section-heading">SELECTION RULES</div>

            ${field("weight", "Selection weight",
                old.weight || 1, "number", { min: .01 })}

            ${field("cooldown", "Cooldown in days",
                old.cooldown || 0, "number", { min: 0 })}

            ${selectField(
                "failureEffect",
                "Effect when quest expires",
                old.failureEffect || "",
                [
                    ["", "None"],
                    ...state.effects.map(e => [e.id, e.name])
                ]
            )}
        `, form => {
            upsert(state.questPools[pool], {
                ...old,
                id: id || uid(),
                name: form.name.trim(),
                description: form.description,
                multiplier: !!form.multiplier,
                rewards: readRewards(form),
                weight: Math.max(.01, number(form.weight, 1)),
                cooldown: Math.max(0, integer(form.cooldown)),
                failureEffect: form.failureEffect
            });
        });
    }

    function localDateTime(date = new Date()) {
        const d = new Date(date);

        return `${dateKey(d)}T` +
            `${String(d.getHours()).padStart(2, "0")}:` +
            `${String(d.getMinutes()).padStart(2, "0")}`;
    }

    function editChallenge(id) {
        const old = state.challenges.find(c => c.id === id) || {};

        editor(id ? "EDIT CHALLENGE" : "CREATE CHALLENGE", `
            ${questFields(old)}

            ${selectField("type", "Type", old.type || "challenge", [
                ["challenge", "Challenge"],
                ["timed", "Timed quest"]
            ])}

            ${field("target", "Progress target",
                old.target || 1, "number", { min: 1 })}

            ${field("unit", "Progress unit", old.unit || "")}

            ${field("start", "Start date and time",
                old.start || localDateTime(), "datetime-local")}

            ${field("end", "Deadline",
                old.end || "", "datetime-local")}

            ${selectField(
                "failureEffect",
                "Effect on expiration",
                old.failureEffect || "",
                [
                    ["", "None"],
                    ...state.effects.map(e => [e.id, e.name])
                ]
            )}

            ${id && old.status === "active"
                ? action("CANCEL CHALLENGE", "cancel-challenge", id, "danger full")
                : ""}
        `, form => {
            if (form.end && form.start &&
                new Date(form.end) <= new Date(form.start)) {

                throw new Error("Deadline must be after the start time.");
            }

            upsert(state.challenges, {
                ...old,
                id: id || uid(),
                name: form.name.trim(),
                description: form.description,
                type: form.type,
                target: Math.max(1, number(form.target)),
                unit: form.unit,
                start: form.start,
                end: form.end,
                progress: old.progress || 0,
                status: old.status || "active",
                multiplier: !!form.multiplier,
                rewards: readRewards(form),
                failureEffect: form.failureEffect
            });
        });
    }


    /* =====================================================
       27. TITLE AND EFFECT EDITORS
       ===================================================== */

    function modifierOptions() {
        return [
            ["xp", "System experience"],
            ["skill", "Skill experience"],
            ["attribute", "Attribute experience"],
            ["money", "Monetary rewards"]
        ];
    }

    function scopeOptions() {
        return [
            ["all", "All activities"],
            ["fixed", "Fixed daily tasks"],
            ["daily", "Daily quests"],
            ["weekly", "Weekly quests"],
            ["side", "Side quests"],
            ["habit", "Habits"],
            ["skill", "Skill practice"],
            ["challenge", "Challenges"],
            ["timed", "Timed quests"]
        ];
    }

    function editTitle(id) {
        const old = state.titles.find(t => t.id === id) || {};

        editor(id ? "EDIT TITLE" : "CREATE TITLE", `
            ${field("name", "Title", old.name, "text", { required: true })}
            ${textArea("description", "Description", old.description || "")}

            ${selectField("condition", "Unlock condition", old.condition || "quests", [
                ["quests", "Completed quests"],
                ["level", "System level"],
                ["streak", "System streak"],
                ["skillLevel", "Number of skills at a level"],
                ["attribute", "Attribute level"],
                ["habits", "Habit completions"],
                ["challenges", "Completed challenges"]
            ])}

            ${field("target", "Required amount",
                old.target || 1, "number", { min: 1 })}

            ${field("skillLevel", "Required skill level (if applicable)",
                old.skillLevel || 10, "number", { min: 1 })}

            ${selectField("attribute", "Required attribute (if applicable)",
                old.attribute || "INT",
                ATTRIBUTE_KEYS
            )}

            <div class="form-section-heading">PASSIVE BONUS</div>

            ${selectField("bonusTarget", "Affected mechanic",
                old.bonusTarget || "xp", modifierOptions())}

            ${selectField("bonusScope", "Activity scope",
                old.bonusScope || "all", scopeOptions())}

            ${field("bonusPercent", "Bonus percentage",
                old.bonusPercent || 5, "number", { min: 0, max: 500 })}

            ${id ? action("DELETE TITLE", "delete-title", id, "danger full") : ""}
        `, form => {
            upsert(state.titles, {
                ...old,
                id: id || uid(),
                name: form.name.trim(),
                description: form.description,
                condition: form.condition,
                target: Math.max(1, number(form.target)),
                skillLevel: Math.max(1, integer(form.skillLevel)),
                attribute: form.attribute,
                bonusTarget: form.bonusTarget,
                bonusScope: form.bonusScope,
                bonusPercent: positive(form.bonusPercent)
            });
        });
    }

    function editEffect(id) {
        const old = state.effects.find(e => e.id === id) || {};

        editor(id ? "EDIT STATUS EFFECT" : "CREATE STATUS EFFECT", `
            ${field("name", "Effect name", old.name, "text", { required: true })}

            ${selectField("type", "Effect type", old.type || "buff", [
                ["buff", "Buff"],
                ["debuff", "Debuff"],
                ["neutral", "Neutral"]
            ])}

            ${selectField("target", "Affected mechanic",
                old.target || "xp", modifierOptions())}

            ${selectField("scope", "Activity scope",
                old.scope || "all", scopeOptions())}

            ${field("modifier", "Percentage modifier (negative for debuffs)",
                old.modifier ?? 10, "number", { min: -100, max: 500 })}

            ${field("hours", "Duration in hours (0 = permanent)",
                old.hours ?? 24, "number", { min: 0 })}

            ${selectField("trigger", "Automatic trigger", old.trigger || "manual", [
                ["manual", "Manual / linked activity"],
                ["allFixed", "Complete all fixed daily tasks"],
                ["allDaily", "Complete all randomized daily quests"],
                ["streak", "Reach a streak milestone"]
            ])}

            ${field("triggerValue", "Streak requirement",
                old.triggerValue || 7, "number", { min: 1 })}

            ${checkField("stackable", "Allow multiple instances", old.stackable)}

            ${id ? action("DELETE EFFECT", "delete-effect", id, "danger full") : ""}
        `, form => {
            upsert(state.effects, {
                ...old,
                id: id || uid(),
                name: form.name.trim(),
                type: form.type,
                target: form.target,
                scope: form.scope,
                modifier: clamp(number(form.modifier), -100, 500),
                hours: positive(form.hours),
                trigger: form.trigger,
                triggerValue: positive(form.triggerValue, 1),
                stackable: !!form.stackable
            });
        });
    }


    /* =====================================================
       28. TREASURY EDITORS
       ===================================================== */

    function editTreasury() {
        const s = state.settings;

        editor("TREASURY CONFIGURATION", `
            ${selectField("currency", "Currency", s.currency, [
                ["EUR", "EUR — Euro"],
                ["USD", "USD — US Dollar"],
                ["GBP", "GBP — British Pound"],
                ["CHF", "CHF — Swiss Franc"],
                ["CAD", "CAD — Canadian Dollar"],
                ["AUD", "AUD — Australian Dollar"]
            ])}

            ${field("startingBalance", "Starting balance",
                s.startingBalance / 100, "number", { step: ".01" })}

            ${field("dailyLimit", "Daily earning limit (0 = unlimited)",
                s.dailyLimit / 100, "number", { min: 0, step: ".01" })}

            ${field("weeklyLimit", "Weekly earning limit (0 = unlimited)",
                s.weeklyLimit / 100, "number", { min: 0, step: ".01" })}

            ${field("monthlyLimit", "Monthly earning limit (0 = unlimited)",
                s.monthlyLimit / 100, "number", { min: 0, step: ".01" })}

            ${checkField(
                "moneyMultipliers",
                "Allow monetary reward modifiers",
                s.moneyMultipliers
            )}

            <div class="form-section-heading">DAILY LOGIN REWARDS</div>

            ${rewardFields(s.loginRewards)}

            <p class="muted small">
                Changes affect future rewards.
                Currency changes relabel amounts; they do not convert exchange rates.
            </p>
        `, form => {
            s.currency = form.currency;
            s.startingBalance = cents(form.startingBalance);
            s.dailyLimit = Math.max(0, cents(form.dailyLimit));
            s.weeklyLimit = Math.max(0, cents(form.weeklyLimit));
            s.monthlyLimit = Math.max(0, cents(form.monthlyLimit));
            s.moneyMultipliers = !!form.moneyMultipliers;
            s.loginRewards = readRewards(form);
        });
    }

    function editTransaction(type) {
        const spending = type === "spending";

        editor(spending ? "RECORD SPENDING" : "BALANCE ADJUSTMENT", `
            ${field("name", "Description", "", "text", { required: true })}

            ${field("amount",
                spending ? "Amount spent" : "Amount (+ or −)",
                "",
                "number",
                { required: true, step: ".01", ...(spending ? { min: .01 } : {}) }
            )}

            ${field("date", "Date", today(), "date")}
        `, form => {
            let amount = cents(form.amount);

            if (spending) amount = -Math.abs(amount);

            if (!amount) throw new Error("Enter a nonzero amount.");

            if (form.date > today()) {
                throw new Error("Future transactions are not supported.");
            }

            const reserved = state.goals.reduce(
                (sum, g) => sum + number(g.allocated), 0
            );

            if (currentBalance() + amount < reserved) {
                throw new Error(
                    "Insufficient unallocated reward balance."
                );
            }

            state.transactions.push({
                id: uid(),
                name: form.name.trim(),
                amount,
                type,
                date: form.date || today(),
                timestamp: Date.now()
            });
        });
    }

    function editGoal(id) {
        const old = state.goals.find(g => g.id === id) || {};

        editor(id ? "EDIT REWARD GOAL" : "CREATE REWARD GOAL", `
            ${field("name", "Goal name", old.name, "text", { required: true })}

            ${field("target", "Target amount",
                (old.target || 0) / 100,
                "number", { min: .01, step: ".01" })}

            ${field("allocated", "Reserved amount",
                (old.allocated || 0) / 100,
                "number", { min: 0, step: ".01" })}

            ${id ? action("DELETE GOAL", "delete-goal", id, "danger full") : ""}
        `, form => {
            const target = Math.max(1, cents(form.target));
            const allocated = Math.max(0, cents(form.allocated));

            const other = state.goals
                .filter(g => g.id !== id)
                .reduce((sum, g) => sum + g.allocated, 0);

            if (allocated > target) {
                throw new Error("Reserved amount exceeds the goal.");
            }

            if (allocated + other > currentBalance()) {
                throw new Error("Insufficient available balance.");
            }

            upsert(state.goals, {
                id: id || uid(),
                name: form.name.trim(),
                target,
                allocated
            });
        });
    }


    /* =====================================================
       29. SYSTEM CONFIGURATION EDITORS
       ===================================================== */

    function editProgression(attribute = false) {
        const key = attribute
            ? "attributeProgression"
            : "progression";

        editor(
            attribute ? "ATTRIBUTE PROGRESSION" : "SYSTEM PROGRESSION",
            curveFields(state.settings[key]),
            form => {
                state.settings[key] = {
                    ...readCurve(form),
                    startLevel: 1
                };
            }
        );
    }

    function editStreaks() {
        editor("STREAK CONFIGURATION", `
            ${selectField("rule", "Daily requirement", state.settings.streakRule, [
                ["login", "Open the system"],
                ["activity", "Complete any activity"],
                ["fixed", "Complete all fixed daily tasks"],
                ["daily", "Complete all randomized daily quests"]
            ])}

            ${textArea(
                "milestones",
                "Milestones (days:multiplier, one per line)",
                state.settings.streakMilestones
                    .map(m => `${m.days}:${m.multiplier}`)
                    .join("\n")
            )}
        `, form => {
            const milestones = form.milestones
                .split("\n")
                .map(line => {
                    const [days, multiplier] = line.split(":").map(Number);
                    return { days, multiplier };
                })
                .filter(m =>
                    Number.isFinite(m.days) &&
                    m.days > 0 &&
                    Number.isFinite(m.multiplier) &&
                    m.multiplier >= 1 &&
                    m.multiplier <= 10
                );

            state.settings.streakRule = form.rule;
            state.settings.streakMilestones = milestones;
        });
    }

    function editAppearance() {
        editor("INTERFACE CONFIGURATION", `
            ${field("accent", "Accent color",
                state.settings.accent || "#b983ed", "color")}

            ${checkField(
                "animations",
                "Enable interface animations",
                state.settings.animations !== false
            )}

            ${checkField(
                "compact",
                "Extra compact dashboard",
                state.settings.compact
            )}
        `, form => {
            state.settings.accent = form.accent;
            state.settings.animations = !!form.animations;
            state.settings.compact = !!form.compact;

            applyAppearance();
        });
    }

    function applyAppearance() {
        document.documentElement.style.setProperty(
            "--accent",
            state.settings.accent || "#b983ed"
        );

        document.body.classList.toggle(
            "reduce-motion",
            state.settings.animations === false
        );

        document.body.classList.toggle(
            "extra-compact",
            !!state.settings.compact
        );
    }


    /* =====================================================
       30. BACKUP AND DATABASE
       ===================================================== */

    function exportBackup() {
        const payload = JSON.stringify(state, null, 2);

        const blob = new Blob([payload], {
            type: "application/json"
        });

        const url = URL.createObjectURL(blob);

        const a = document.createElement("a");

        a.href = url;
        a.download = `SYSTEM-backup-${today()}.json`;

        a.click();

        setTimeout(() => URL.revokeObjectURL(url), 1000);

        notify("Backup exported.");
    }

    async function importBackup(file) {
        if (!file) return;

        try {
            const parsed = JSON.parse(await file.text());

            const imported = DB.validate(parsed);

            if (!imported) {
                throw new Error("Invalid SYSTEM backup.");
            }

            if (!confirm("Replace all current data with this backup?")) {
                return;
            }

            state = imported;

            processLogin();
            applyAppearance();
            commit();

            notify("Backup imported.");

        } catch (error) {
            notify(error.message || "Import failed.", "error");
        }

        $("import-file").value = "";
    }

    function resetDatabase() {
        if (!confirm(
            "Permanently erase all SYSTEM data? Export a backup first."
        )) return;

        if (!confirm("Confirm complete database reset.")) return;

        state = DB.create();

        processLogin();
        applyAppearance();

        closeEditor();
        closeWindow();

        commit();

        notify("System reset.");
    }


    /* =====================================================
       31. ACTION ROUTER
       ===================================================== */

    function handleAction(name, id, element) {

        switch (name) {

            case "open-panel":
                openWindow(id);
                break;

            case "tab":
                UI.tab = id;
                $("window-content").scrollTop = 0;
                renderWindow();
                break;

            case "edit-stat":
                editStatistic(id);
                break;

            case "archive-stat": {
                const item = state.statistics.find(s => s.id === id);
                if (item) item.archived = !item.archived;
                commit();
                break;
            }

            case "delete-stat":
                if (confirm("Delete this statistic and all its history?")) {
                    state.statistics = state.statistics.filter(s => s.id !== id);
                    delete state.statLogs[id];
                    closeEditor();
                    commit();
                }
                break;

            case "edit-skill":
                editSkill(id);
                break;

            case "skill-xp":
                addSkillXP(id);
                break;

            case "skill-history":
                skillHistory(id);
                break;

            case "archive-skill":
            case "restore-skill": {
                const skill = state.skills.find(s => s.id === id);
                if (skill) skill.archived = name === "archive-skill";
                closeEditor();
                commit();
                break;
            }

            case "reverse-event": {
                const event = state.events.find(e => e.id === id);

                if (event && confirm("Reverse this experience entry?")) {
                    reverseReward(event.key);
                    closeEditor();
                    commit();
                }
                break;
            }

            case "edit-habit":
                editHabit(id);
                break;

            case "archive-habit": {
                const habit = state.habits.find(h => h.id === id);
                if (habit) habit.archived = !habit.archived;
                commit();
                break;
            }

            case "toggle-habit": {
                const habit = state.habits.find(h => h.id === id);

                if (habit) {
                    setHabitValue(
                        id,
                        UI.selectedDate,
                        habitComplete(habit, UI.selectedDate)
                            ? 0 : habit.target
                    );
                }
                break;
            }

            case "habit-day":
                logHabit(id, element.dataset.date || UI.selectedDate);
                break;

            case "edit-fixed":
                editFixed(id);
                break;

            case "toggle-fixed":
                toggleFixed(id);
                break;

            case "archive-fixed": {
                const task = state.fixedTasks.find(t => t.id === id);
                if (task) task.archived = true;
                closeEditor();
                commit();
                break;
            }

            case "pool-select":
                UI.questPool = id;
                renderWindow();
                break;

            case "manage-pool":
                UI.questPool = id;
                UI.tab = "pools";
                renderWindow();
                break;

            case "edit-template":
                editTemplate(id);
                break;

            case "archive-template": {
                const q = state.questPools[UI.questPool]
                    .find(q => q.id === id);

                if (q) q.archived = !q.archived;
                commit();
                break;
            }

            case "spin":
                drawQuests(id);
                break;

            case "complete-quest":
                completeQuest(id);
                break;

            case "undo-quest":
                if (confirm("Reverse this quest and its rewards?")) {
                    undoQuest(id);
                }
                break;

            case "edit-challenge":
                editChallenge(id);
                break;

            case "challenge-progress": {
                const c = state.challenges.find(c => c.id === id);

                if (!c) break;

                editor("UPDATE CHALLENGE", `
                    <h3>${esc(c.name)}</h3>
                    ${field("value", "Current total progress",
                        c.progress, "number", { min: 0, max: c.target })}
                    ${row("Target", `${c.target} ${c.unit || ""}`)}
                `, form => challengeProgress(id, form.value));

                break;
            }

            case "cancel-challenge": {
                const c = state.challenges.find(c => c.id === id);

                if (c && confirm("Cancel this challenge?")) {
                    c.status = "cancelled";
                    closeEditor();
                    commit();
                }
                break;
            }

            case "edit-title":
                editTitle(id);
                break;

            case "equip-title":
                if (state.unlockedTitles.includes(id)) {
                    state.equippedTitle = id;
                    commit();
                }
                break;

            case "delete-title":
                if (confirm("Delete this title?")) {
                    state.titles = state.titles.filter(t => t.id !== id);

                    state.unlockedTitles = state.unlockedTitles.filter(
                        value => value !== id
                    );

                    if (state.equippedTitle === id) {
                        state.equippedTitle = null;
                    }

                    closeEditor();
                    commit();
                }
                break;

            case "edit-effect":
                editEffect(id);
                break;

            case "activate-effect":
                activateEffect(id);
                commit();
                notify("Status effect activated.");
                break;

            case "remove-effect":
                state.activeEffects = state.activeEffects.filter(e => e.id !== id);
                commit();
                break;

            case "delete-effect":
                if (confirm("Delete this effect template?")) {
                    state.effects = state.effects.filter(e => e.id !== id);

                    state.activeEffects = state.activeEffects.filter(
                        e => e.templateId !== id
                    );

                    closeEditor();
                    commit();
                }
                break;

            case "edit-progression":
                editProgression(false);
                break;

            case "edit-attribute-progression":
                editProgression(true);
                break;

            case "edit-streaks":
                editStreaks();
                break;

            case "edit-treasury":
                editTreasury();
                break;

            case "spending":
                editTransaction("spending");
                break;

            case "adjustment":
                editTransaction("adjustment");
                break;

            case "edit-goal":
                editGoal(id);
                break;

            case "delete-goal":
                if (confirm("Delete this saving goal?")) {
                    state.goals = state.goals.filter(g => g.id !== id);
                    closeEditor();
                    commit();
                }
                break;

            case "select-date":
                UI.selectedDate = id;
                renderWindow();
                break;

            case "record-date":
                UI.selectedDate = shiftDate(
                    UI.selectedDate,
                    integer(id)
                );

                if (UI.selectedDate > today()) {
                    UI.selectedDate = today();
                }

                renderWindow();
                break;

            case "calendar-month":
                UI.calendarDate = new Date(
                    UI.calendarDate.getFullYear(),
                    UI.calendarDate.getMonth() + integer(id),
                    1
                );

                renderWindow();
                break;

            case "save-note":
                if (UI.selectedDate > today()) {
                    notify("Future daily records cannot be edited.");
                    break;
                }

                state.notes[UI.selectedDate] = $("daily-note").value;
                save();
                notify("Daily note saved.");
                break;

            case "calendar-statistics":
                openWindow("statistics");
                break;

            case "calendar-habits":
                openWindow("habits");
                break;

            case "analytics-range":
                UI.analyticsRange = id;
                renderWindow();
                break;

            case "edit-appearance":
                editAppearance();
                break;

            case "export":
                exportBackup();
                break;

            case "import":
                $("import-file").click();
                break;

            case "reset":
                resetDatabase();
                break;
        }
    }


    /* =====================================================
       32. DOM EVENTS
       ===================================================== */

    function bindEvents() {

        document.addEventListener("click", event => {

            const actionElement = event.target.closest("[data-action]");

            if (actionElement) {
                if (actionElement.disabled) return;

                event.preventDefault();

                handleAction(
                    actionElement.dataset.action,
                    actionElement.dataset.id || "",
                    actionElement
                );

                return;
            }

            const panel = event.target.closest("[data-open]");

            if (panel) {
                openWindow(panel.dataset.open, panel);
            }

        });

        document.addEventListener("keydown", event => {

            if (event.key === "Escape") {

                if (!$("achievement-overlay").hidden) {
                    $("achievement-dismiss").click();
                    return;
                }

                if (!$("editor-overlay").hidden) {
                    closeEditor();
                    return;
                }

                if (UI.panel) closeWindow();

                return;
            }

            if (event.key === "Enter" || event.key === " ") {
                const panel = event.target.closest("[data-open]");

                if (panel && panel.tagName !== "BUTTON") {
                    event.preventDefault();
                    openWindow(panel.dataset.open, panel);
                }
            }

        });

        document.addEventListener("change", event => {

            const input = event.target.closest("[data-stat]");

            if (!input) return;

            if (UI.selectedDate > today()) {
                notify("Future records cannot be edited.");
                renderWindow();
                return;
            }

            const id = input.dataset.stat;

            state.statLogs[id] ||= {};

            if (input.value === "") {
                delete state.statLogs[id][UI.selectedDate];
            } else {
                state.statLogs[id][UI.selectedDate] = input.value;
            }

            save();
            renderDashboard();

            notify("Statistic saved.");

        });

        $("window-close").addEventListener("click", closeWindow);

        $("overlay-backdrop").addEventListener("click", closeWindow);

        $("editor-close").addEventListener("click", closeEditor);

        $("editor-cancel").addEventListener("click", closeEditor);

        $("editor-form").addEventListener("submit", event => {

            event.preventDefault();

            if (!UI.editorCallback) return;

            const form = formObject(event.target);

            if (typeof form.name === "string" && !form.name.trim()) {
                notify("Please enter a name.", "error");
                return;
            }

            try {
                UI.editorCallback(form);

                closeEditor();

                commit();

                notify("Configuration saved.");

            } catch (error) {
                notify(error.message || "Unable to save.", "error");
            }

        });

        $("achievement-dismiss").addEventListener("click", () => {

            $("achievement-overlay").hidden = true;

            UI.achievementOpen = false;

            showNextAchievement();

        });

        $("import-file").addEventListener("change", event => {
            importBackup(event.target.files[0]);
        });

        document.addEventListener("visibilitychange", () => {

            if (document.visibilityState === "visible") {
                tick();
            }

        });

    }


    /* =====================================================
       33. AUTOMATIC CLOCK
       ===================================================== */

    function tick() {
        const now = new Date();

        $("header-date").textContent =
            now.toLocaleDateString("en-GB");

        $("header-time").textContent =
            now.toLocaleTimeString(undefined, {
                hour: "2-digit",
                minute: "2-digit"
            });

        if ($("expanded-clock")) {
            $("expanded-clock").textContent =
                now.toLocaleTimeString();
        }

        document.querySelectorAll("[data-countdown]").forEach(el => {
            const end = el.dataset.countdown;

            el.textContent = end
                ? duration(new Date(end).getTime() - Date.now())
                : "NO DEADLINE";
        });

        document.querySelectorAll("[data-expiry]").forEach(el => {
            const expires = number(el.dataset.expiry);

            el.textContent = expires
                ? duration(expires - Date.now())
                : "Permanent";
        });

        const date = today();

        if (date !== UI.lastDate) {
            UI.lastDate = date;

            processLogin();

            UI.selectedDate = date;
            UI.calendarDate = new Date();

            commit();

            notify("A new system day has begun.");
        }

        const expiredEffect = state.activeEffects.some(
            e => e.expires && e.expires <= Date.now()
        );

        const expiredChallenge = state.challenges.some(c =>
            c.status === "active" &&
            c.end &&
            new Date(c.end).getTime() <= Date.now()
        );

        if (expiredEffect || expiredChallenge) {
            commit();
        }
    }


    /* =====================================================
       34. INITIALIZATION
       ===================================================== */

    function initialize() {

        applyAppearance();

        bindEvents();

        processExpirations();

        processLogin();

        evaluateSystem();

        renderDashboard();

        save();

        tick();

        setInterval(tick, 1000);

        console.info("SYSTEM initialized successfully.");

    }

    initialize();

})();
