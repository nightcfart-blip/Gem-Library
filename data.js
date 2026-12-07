"use strict";

/* =========================================================
   SYSTEM — PERSONAL PROGRESSION INTERFACE
   DATABASE & DEFAULT CONFIGURATION
   data.js
   ========================================================= */

(() => {

    const STORAGE_KEY = "SYSTEM_PERSONAL_PROGRESSION";
    const VERSION = 1;

    const ATTRIBUTES = ["STR", "INT", "WIS", "CHA", "CON"];

    function today() {
        const d = new Date();

        return [
            d.getFullYear(),
            String(d.getMonth() + 1).padStart(2, "0"),
            String(d.getDate()).padStart(2, "0")
        ].join("-");
    }

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function isObject(value) {
        return value !== null &&
            typeof value === "object" &&
            !Array.isArray(value);
    }

    function numeric(value, fallback = 0) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }


    /* =====================================================
       01. REWARD STRUCTURE
       ===================================================== */

    function rewards() {
        return {
            xp: 0,
            money: 0,

            attributes: {
                STR: 0,
                INT: 0,
                WIS: 0,
                CHA: 0,
                CON: 0
            },

            skills: {},
            effects: []
        };
    }


    /* =====================================================
       02. DEFAULT SETTINGS
       ===================================================== */

    function defaultSettings() {

        return {

            /* SYSTEM PROGRESSION */

            progression: {
                startLevel: 1,
                baseXP: 100,
                growth: 25,
                curve: "linear",
                maxLevel: 1000
            },

            /* CORE ATTRIBUTE PROGRESSION */

            attributeProgression: {
                startLevel: 1,
                baseXP: 100,
                growth: 15,
                curve: "linear",
                maxLevel: 100
            },

            /* TREASURY
               All monetary values are stored in cents.
               100 = 1.00 EUR.
            */

            currency: "EUR",

            startingBalance: 0,

            dailyLimit: 0,
            weeklyLimit: 0,
            monthlyLimit: 0,

            moneyMultipliers: false,

            /* DAILY LOGIN */

            loginRewards: rewards(),

            /* CONSISTENCY */

            streakRule: "login",

            streakMilestones: [
                { days: 3, multiplier: 1.10 },
                { days: 7, multiplier: 1.25 },
                { days: 14, multiplier: 1.35 },
                { days: 30, multiplier: 1.50 },
                { days: 60, multiplier: 1.75 },
                { days: 100, multiplier: 2.00 },
                { days: 365, multiplier: 3.00 }
            ],

            /* APPEARANCE */

            accent: "#b983ed",
            animations: true,
            compact: false

        };
    }


    /* =====================================================
       03. CREATE DATABASE
       ===================================================== */

    function create() {

        return {

            version: VERSION,

            createdDate: today(),

            lastKnownLevel: 1,

            settings: defaultSettings(),

            /* PROGRESSION HISTORY */

            events: [],

            /* PERSONAL STATISTICS */

            statistics: [],

            statLogs: {},

            /* SKILL LIBRARY */

            skills: [],

            /* HABIT MATRIX */

            habits: [],

            habitLogs: {},

            /* QUEST SYSTEM */

            fixedTasks: [],

            questPools: {
                daily: [],
                weekly: [],
                side: []
            },

            batches: [],

            challenges: [],

            /* TITLES */

            titles: [],

            unlockedTitles: [],

            equippedTitle: null,

            /* STATUS EFFECTS */

            effects: [],

            activeEffects: [],

            effectTriggers: [],

            /* TREASURY */

            transactions: [],

            goals: [],

            /* CHRONICLE */

            loginDays: [],

            notes: {}

        };
    }


    /* =====================================================
       04. DATABASE MERGING
       ===================================================== */

    function mergeDefaults(defaults, incoming) {

        if (Array.isArray(defaults)) {

            return Array.isArray(incoming)
                ? clone(incoming)
                : clone(defaults);

        }

        if (isObject(defaults)) {

            const result = {};

            const source = isObject(incoming)
                ? incoming
                : {};

            for (const key of Object.keys(defaults)) {

                result[key] = mergeDefaults(
                    defaults[key],
                    source[key]
                );

            }

            for (const key of Object.keys(source)) {

                if (
                    key === "__proto__" ||
                    key === "constructor" ||
                    key === "prototype"
                ) continue;

                if (!Object.prototype.hasOwnProperty.call(
                    result, key
                )) {

                    result[key] = clone(source[key]);

                }
            }

            return result;

        }

        if (incoming === undefined) {
            return defaults;
        }

        if (typeof defaults === "number") {
            return numeric(incoming, defaults);
        }

        if (typeof defaults === "boolean") {
            return typeof incoming === "boolean"
                ? incoming
                : defaults;
        }

        if (typeof defaults === "string") {
            return typeof incoming === "string"
                ? incoming
                : defaults;
        }

        return incoming;
    }


    /* =====================================================
       05. REWARD VALIDATION
       ===================================================== */

    function normalizeRewards(input) {

        const result = mergeDefaults(
            rewards(),
            input
        );

        result.xp = Math.max(
            0, numeric(result.xp)
        );

        result.money = Math.round(
            Math.max(0, numeric(result.money))
        );

        for (const key of ATTRIBUTES) {

            result.attributes[key] = Math.max(
                0,
                numeric(result.attributes[key])
            );

        }

        for (const key of Object.keys(result.skills)) {

            result.skills[key] = Math.max(
                0,
                numeric(result.skills[key])
            );

        }

        return result;

    }


    /* =====================================================
       06. DATABASE VALIDATION
       ===================================================== */

    function validate(input) {

        if (!isObject(input)) return null;

        if (
            !isObject(input.settings) ||
            !Array.isArray(input.events) ||
            !Array.isArray(input.skills) ||
            !Array.isArray(input.habits)
        ) {

            return null;

        }

        const result = mergeDefaults(
            create(),
            input
        );

        result.version = VERSION;

        if (
            !/^\d{4}-\d{2}-\d{2}$/.test(
                result.createdDate
            )
        ) {

            result.createdDate = today();

        }

        const settings = result.settings;

        settings.currency = /^[A-Z]{3}$/.test(
            settings.currency
        )
            ? settings.currency
            : "EUR";

        settings.startingBalance = Math.round(
            numeric(settings.startingBalance)
        );

        for (const key of [
            "dailyLimit",
            "weeklyLimit",
            "monthlyLimit"
        ]) {

            settings[key] = Math.max(
                0,
                Math.round(numeric(settings[key]))
            );

        }

        settings.loginRewards = normalizeRewards(
            settings.loginRewards
        );

        settings.streakMilestones =
            settings.streakMilestones
                .filter(isObject)
                .map(m => ({

                    days: Math.max(
                        1,
                        Math.round(numeric(m.days, 1))
                    ),

                    multiplier: Math.max(
                        0,
                        numeric(m.multiplier, 1)
                    )

                }))
                .sort((a, b) => a.days - b.days);

        if (!/^#[0-9a-f]{6}$/i.test(settings.accent)) {

            settings.accent = "#b983ed";

        }

        for (const key of [
            "progression",
            "attributeProgression"
        ]) {

            const config = settings[key];

            config.startLevel = Math.max(
                1,
                Math.round(numeric(config.startLevel, 1))
            );

            config.baseXP = Math.max(
                1,
                numeric(config.baseXP, 100)
            );

            config.growth = Math.max(
                0,
                numeric(config.growth, 10)
            );

            config.maxLevel = Math.max(
                config.startLevel,
                Math.round(numeric(config.maxLevel, 100))
            );

        }

        /* Remove malformed collection entries. */

        for (const key of [

            "events",
            "statistics",
            "skills",
            "habits",
            "fixedTasks",
            "batches",
            "challenges",
            "titles",
            "effects",
            "activeEffects",
            "transactions",
            "goals"

        ]) {

            result[key] = result[key].filter(isObject);

        }

        for (const pool of ["daily", "weekly", "side"]) {

            result.questPools[pool] =
                result.questPools[pool].filter(isObject);

        }

        result.loginDays = [...new Set(
            result.loginDays.filter(
                date => typeof date === "string" &&
                    /^\d{4}-\d{2}-\d{2}$/.test(date)
            )
        )];

        result.unlockedTitles = [...new Set(
            result.unlockedTitles.filter(
                id => typeof id === "string"
            )
        )];

        result.lastKnownLevel = Math.max(
            1,
            Math.round(numeric(result.lastKnownLevel, 1))
        );

        return result;

    }


    /* =====================================================
       07. PERSISTENT STORAGE
       ===================================================== */

    function load() {

        try {

            const raw = localStorage.getItem(
                STORAGE_KEY
            );

            if (!raw) return create();

            const parsed = JSON.parse(raw);

            const validated = validate(parsed);

            if (validated) return validated;

            console.warn(
                "SYSTEM: Invalid database structure."
            );

        } catch (error) {

            console.error(
                "SYSTEM: Database could not be loaded.",
                error
            );

        }

        return create();

    }

    function save(state) {

        if (!isObject(state)) {

            throw new Error(
                "SYSTEM: Invalid database."
            );

        }

        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(state)
        );

        return true;

    }


    /* =====================================================
       08. PUBLIC DATABASE INTERFACE
       ===================================================== */

    window.SystemData = Object.freeze({

        version: VERSION,

        storageKey: STORAGE_KEY,

        create,

        load,

        save,

        validate

    });

})();
