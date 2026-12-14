import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Crown, Shield, User, Maximize2, Minimize2, Play, RotateCcw,
  Users, AlertTriangle, CheckCircle2, Sparkles, Zap, RefreshCw,
  Award, TrendingUp, Wallet, Smile, HeartHandshake, ChevronRight,
  SlidersHorizontal, Lock, Timer, Hourglass, UserCheck, EyeOff, Trash2
} from 'lucide-react';
import { db, isFirebaseConfigured } from './firebaseConfig';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';

// Числовые Telegram ID главных администраторов (если заходят из TG)
export const ADMIN_IDS = [];

// Фиксированный секретный пароль для доступа к админке
const ADMIN_SECRET_PASSWORD = "31050210";

const TOTAL_ROUNDS = 10;
const ROUND_DURATION_SEC = 45;

// Штраф за пропуск хода по истечении 45 секунд (применяется к каждому из 4 показателей)
const AFK_PENALTY_PER_STAT = -10;

const ROUNDS = [
  {
    id: 1,
    title: 'Оценка работы',
    situation: 'Команда жалуется, что нормы выработки оторваны от жизни: кто-то справляется за полдня, а кто-то не успевает даже с переработками.',
    options: [
      {
        key: 'А',
        text: 'Пересмотреть нормы вместе с командой под реальный темп',
        riskHint: 'Временное проседание темпа в обмен на рост доверия и спокойствия.',
        effects: { productivity: -5, mood: 12, reputation: 6 }
      },
      {
        key: 'Б',
        text: 'Оставить нормы как есть и платить бонус за перевыполнение',
        riskHint: 'Стимулирует быстрый результат, но тратит резервы и давит на тех, кто не тянет.',
        effects: { budget: -10, productivity: 10, mood: -5 }
      },
      {
        key: 'В',
        text: 'Ужесточить контроль и штрафовать за невыполнение нормы',
        riskHint: 'Резкий удар по настрою и авторитету руководителя при краткосрочном рывке.',
        effects: { productivity: 8, mood: -18, reputation: -10 }
      }
    ]
  },
  {
    id: 2,
    title: 'Сорванные дедлайны и премии',
    situation: 'В отделе сорвали два срока подряд, люди задерживались по вечерам, но обещанной премии в этом месяце нет.',
    options: [
      {
        key: 'А',
        text: 'Выплатить разовую премию из резерва и поблагодарить команду',
        riskHint: 'Сильно поднимает моральный дух и выработку, но заметно бьёт по кассе.',
        effects: { budget: -18, productivity: 8, mood: 14 }
      },
      {
        key: 'Б',
        text: 'Пообещать «повышение позже», а сейчас закрыть задачу на энтузиазме',
        riskHint: 'Обещания без подкрепления портят настрой и доверие к словам.',
        effects: { productivity: 4, mood: -14, reputation: -6 }
      },
      {
        key: 'В',
        text: 'Сдвинуть дедлайны и дать людям спокойно доделать работу днём',
        riskHint: 'Снимает перегрев и даёт передышку, но сдвигает темп и влияет на репутацию.',
        effects: { productivity: -10, mood: 10, reputation: -4 }
      }
    ]
  },
  {
    id: 3,
    title: 'Контроль или доверие',
    situation: 'Часть сотрудников стала часто отвлекаться в рабочее время, но ключевые задачи пока закрываются.',
    options: [
      {
        key: 'А',
        text: 'Ввести жёсткий трекер активности и отчёты каждые два часа',
        riskHint: 'Микроконтроль вызывает раздражение и снижает доверие в коллективе.',
        effects: { productivity: 6, mood: -16, reputation: -6 }
      },
      {
        key: 'Б',
        text: 'Перейти на оценку по готовому результату и чётким срокам',
        riskHint: 'Повышает самостоятельность и отдачу без лишнего давления.',
        effects: { productivity: 10, mood: 12, reputation: 5 }
      },
      {
        key: 'В',
        text: 'Провести личные короткие созвоны и узнать, где люди застряли',
        riskHint: 'Требует немного времени/ресурсов, зато выявляет узкие места и укрепляет контакт.',
        effects: { budget: -4, productivity: 6, mood: 8, reputation: 4 }
      }
    ]
  },
  {
    id: 4,
    title: 'Внимание к команде',
    situation: 'Вы перевели отдел в новое пространство и впервые за долгое время стали чаще общаться с людьми напрямую.',
    options: [
      {
        key: 'А',
        text: 'Регулярно собирать обратную связь и улучшать мелочи по запросам',
        riskHint: 'Небольшие вложения в быт и процессы дают хороший рост настроя и отдачи.',
        effects: { budget: -6, productivity: 9, mood: 12 }
      },
      {
        key: 'Б',
        text: 'Сделать красивый вид для галочки и вернуться к прежнему стилю',
        riskHint: 'Расходы есть, а реального вовлечения команды почти нет.',
        effects: { budget: -12, mood: 3, reputation: 4 }
      },
      {
        key: 'В',
        text: 'Ничего не менять — пусть работают, раз всё и так крутится',
        riskHint: 'Экономит деньги сейчас, но незаметно подтачивает темп и настрой.',
        effects: { productivity: -3, mood: -7 }
      }
    ]
  },
  {
    id: 5,
    title: 'Уход сильных сотрудников',
    situation: 'За месяц уволились двое опытных специалистов — говорят, что устали и нашли предложение получше.',
    options: [
      {
        key: 'А',
        text: 'Поднять зарплату оставшимся ключевым людям и нанять стажёра',
        riskHint: 'Заметный расход, но удерживает костяк и поддерживает командный дух.',
        effects: { budget: -16, productivity: 6, mood: 10 }
      },
      {
        key: 'Б',
        text: 'Раскидать их задачи между текущими сотрудниками без доплат',
        riskHint: 'Высокий риск перегрузки и падения настроя у оставшихся людей.',
        effects: { productivity: 5, mood: -18, reputation: -8 }
      },
      {
        key: 'В',
        text: 'Нанять дорогого временного подрядчика, чтобы быстро закрыть дыру',
        riskHint: 'Быстро закрывает объём работ, но обходится дорого бюджету.',
        effects: { budget: -20, productivity: 10, reputation: 3 }
      }
    ]
  },
  {
    id: 6,
    title: 'Напряжение внутри коллектива',
    situation: 'Один из сотрудников стал мишенью для колкостей, шуток за спиной и игнора в общем чате.',
    options: [
      {
        key: 'А',
        text: 'Жёстко пресечь травлю, поговорить со сторонами и задать правила',
        riskHint: 'Требует управленческой твёрдости, но оздоравливает климат и репутацию.',
        effects: { productivity: 5, mood: 12, reputation: 10 }
      },
      {
        key: 'Б',
        text: 'Перевести человека в другой отдел и сделать вид, что ничего нет',
        riskHint: 'Не лечит причину конфликта и бьёт по доверию к руководству.',
        effects: { mood: -10, reputation: -12 }
      },
      {
        key: 'В',
        text: 'Сказать, что «взрослые люди разберутся сами» и не вмешиваться',
        riskHint: 'Бездействие усугубляет напряжение и снижает эффективность всей группы.',
        effects: { productivity: -8, mood: -16, reputation: -10 }
      }
    ]
  },
  {
    id: 7,
    title: 'Спор по сменам и выходным',
    situation: 'Представители сотрудников требуют пересмотреть график смен и добавить оплату за работу в выходные.',
    options: [
      {
        key: 'А',
        text: 'Договориться о компромиссе: часть выходных выше оплатить, график гибче',
        riskHint: 'Баланс затрат и уступок: сохраняет диалог, настрой и выработку.',
        effects: { budget: -14, productivity: 6, mood: 14, reputation: 6 }
      },
      {
        key: 'Б',
        text: 'Отказать в жёсткой форме и сослаться на внутренний регламент',
        riskHint: 'Жёсткая позиция без диалога резко ухудшает настрой и репутацию.',
        effects: { productivity: -6, mood: -20, reputation: -12 }
      },
      {
        key: 'В',
        text: 'Согласиться на все требования сразу, чтобы быстро погасить спор',
        riskHint: 'Сильно нагружает бюджет, хотя даёт быстрый всплеск выработки.',
        effects: { budget: -22, productivity: 15, reputation: 2 }
      }
    ]
  },
  {
    id: 8,
    title: 'Новые инструменты и программы',
    situation: 'Появился новый инструмент, который убирает часть рутины, но требует настройки и привычки.',
    options: [
      {
        key: 'А',
        text: 'Внедрить постепенно, выделить время на обучение и помочь перестроиться',
        riskHint: 'Умеренные вложения дают устойчивый рост выработки без срыва темпа.',
        effects: { budget: -12, productivity: 14, mood: 8, reputation: 5 }
      },
      {
        key: 'Б',
        text: 'Включить всем с понедельника и требовать прежнюю скорость сразу',
        riskHint: 'Резкий старт без адаптации вызывает стресс и падение выработки.',
        effects: { budget: -6, productivity: -8, mood: -15, reputation: -5 }
      },
      {
        key: 'В',
        text: 'Отложить внедрение — лучше по старинке, без лишней суеты',
        riskHint: 'Сохраняет привычный уклад, но тормозит развитие и репутацию.',
        effects: { productivity: -6, mood: 4, reputation: -6 }
      }
    ]
  },
  {
    id: 9,
    title: 'Разница в зарплатах за похожую работу',
    situation: 'Выяснилось, что два сотрудника делают примерно одинаковый объём работы, но получают заметно разные деньги.',
    options: [
      {
        key: 'А',
        text: 'Выровнять оплату по понятным критериям и открыто объяснить правила',
        riskHint: 'Прозрачность и справедливость укрепляют команду и доверие.',
        effects: { budget: -14, productivity: 7, mood: 14, reputation: 8 }
      },
      {
        key: 'Б',
        text: 'Запретить обсуждать зарплаты и оставить всё как есть',
        riskHint: 'Замалчивание не решает проблему и усиливает недовольство.',
        effects: { productivity: -4, mood: -14, reputation: -9 }
      },
      {
        key: 'В',
        text: 'Срезать выплату тому, кто получал больше, чтобы сравнять',
        riskHint: 'Пополняет бюджет на пару пунктов, но наносит тяжёлый удар по настрою и доверию.',
        effects: { budget: 6, productivity: -7, mood: -22, reputation: -14 }
      }
    ]
  },
  {
    id: 10,
    title: 'Усталость и выгорание перед финалом',
    situation: 'Команда на пределе: люди раздражаются по пустякам, чаще ошибаются и работают на остатках сил.',
    options: [
      {
        key: 'А',
        text: 'Дать короткий выходной / разгрузку и снять второстепенные задачи',
        riskHint: 'Помогает восстановить силы и сохранить людей к завершению этапа.',
        effects: { budget: -8, productivity: 6, mood: 16, reputation: 8 }
      },
      {
        key: 'Б',
        text: 'Дожать проект до конца любыми силами, а отдых перенести на потом',
        riskHint: 'Выжимает остаток ресурса ценой сильного провала настроя.',
        effects: { productivity: 9, mood: -20, reputation: -10 }
      },
      {
        key: 'В',
        text: 'Передать часть задач внешним исполнителям и сберечь людей',
        riskHint: 'Снижает нагрузку на команду и держит темп за счёт бюджета.',
        effects: { budget: -16, productivity: 8, mood: 10, reputation: 5 }
      }
    ]
  }
];

const INITIAL_STATS = {
  budget: 70,
  productivity: 70,
  mood: 70,
  reputation: 70
};

const INITIAL_SPECIALS = {
  survey: false,
  boost: false,
  reboot: false
};

const INITIAL_GAME_STATE = {
  round: 1,
  status: 'lobby', // 'lobby' | 'active' | 'finished'
  roundStartedAt: null,
  players: {},
  updatedAt: Date.now()
};

const LOCAL_SYNC_KEY = 'labor_tactics_game_state_v2';
const LOCAL_USER_KEY = 'labor_tactics_demo_user_v1';
const CHANNEL_NAME = 'labor_tactics_game_channel_v2';

function clampStat(val) {
  return Math.max(0, Math.min(100, Math.round(val)));
}

function getCrisisReason(stats) {
  if (stats.budget <= 0) return { code: 'bankruptcy', label: 'Банкротство', detail: 'Бюджет упал до 0% — средств на работу больше нет.' };
  if (stats.productivity <= 0) return { code: 'plan_fail', label: 'Провал плана', detail: 'Выработка упала до 0% — задачи не выполняются.' };
  if (stats.mood <= 0) return { code: 'strike', label: 'Забастовка', detail: 'Настрой упал до 0% — команда остановила работу.' };
  if (stats.reputation <= 0) return { code: 'trust_crisis', label: 'Кризис доверия', detail: 'Репутация упала до 0% — доверие к управлению утрачено.' };
  return null;
}

function calcIndex(stats) {
  const avg = (stats.budget + stats.productivity + stats.mood + stats.reputation) / 4;
  return Math.round(avg * 10) / 10;
}

function getArchetype(avgIndex, crisis) {
  if (crisis) {
    return {
      title: 'Антикризисный пожарный',
      badge: 'Кризисный финал',
      description: 'В игре случился срыв по одной из ключевых шкал. Главный урок: баланс бюджета, темпа и человеческого настроя нельзя проверять на прочность до нуля.'
    };
  }
  if (avgIndex >= 78) {
    return {
      title: 'Стратег живого труда',
      badge: 'Высший класс',
      description: 'Вы умело сочетаете расчёт ресурсов, реальные нормы и заботу о людях. Команда сохраняет темп без выгорания и с высоким доверием.'
    };
  }
  if (avgIndex >= 60) {
    return {
      title: 'Прагматичный управленец',
      badge: 'Уверенный результат',
      description: 'Вы находите рабочие компромиссы между задачами и состоянием команды, удерживая дело в рабочем тонусе.'
    };
  }
  if (avgIndex >= 40) {
    return {
      title: 'Тактик выживания',
      badge: 'На грани',
      description: 'Вы прошли дистанцию, но часть решений давалась тяжело и оставила заметные шрамы на показателях.'
    };
  }
  return {
    title: 'Экстремал ручного управления',
    badge: 'Тяжёлый финал',
    description: 'Показатели просели почти до критических отметок. В реальной работе команде срочно нужны прозрачность и бережные решения.'
  };
}

function detectTelegramUser() {
  try {
    const tg = window.Telegram?.WebApp;
    const tgUser = tg?.initDataUnsafe?.user;
    if (tgUser && tgUser.id) {
      const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || tgUser.username || `Игрок ${tgUser.id}`;
      return {
        id: String(tgUser.id),
        numericId: Number(tgUser.id),
        name: fullName,
        username: tgUser.username || '',
        source: 'telegram'
      };
    }
  } catch (_) {}

  let saved = null;
  try {
    const raw = sessionStorage.getItem(LOCAL_USER_KEY) || localStorage.getItem(LOCAL_USER_KEY);
    if (raw) saved = JSON.parse(raw);
  } catch (_) {}

  if (saved && saved.id) {
    return { ...saved, source: 'browser' };
  }

  const randNum = Math.floor(100000 + Math.random() * 900000);
  const generated = {
    id: `web_${randNum}`,
    numericId: randNum,
    name: `Игрок #${randNum}`,
    username: '',
    source: 'browser'
  };
  try {
    sessionStorage.setItem(LOCAL_USER_KEY, JSON.stringify(generated));
  } catch (_) {}
  return generated;
}

function createFreshPlayer(user) {
  return {
    id: user.id,
    name: user.name,
    stats: { ...INITIAL_STATS },
    specials: { ...INITIAL_SPECIALS },
    activeSurveyRound: null,
    nextMoodHalved: false,
    nextProductivityBonus: 0,
    choices: {},
    missedRounds: {},
    crisis: null,
    eliminatedAtRound: null,
    updatedAt: Date.now()
  };
}

function applyMissedRoundPenalty(player, roundNum) {
  if (!player || player.crisis) return player;
  if (player.choices?.[roundNum] || player.missedRounds?.[roundNum]) return player;

  const nextStats = {
    budget: clampStat(player.stats.budget + AFK_PENALTY_PER_STAT),
    productivity: clampStat(player.stats.productivity + AFK_PENALTY_PER_STAT),
    mood: clampStat(player.stats.mood + AFK_PENALTY_PER_STAT),
    reputation: clampStat(player.stats.reputation + AFK_PENALTY_PER_STAT)
  };

  const crisis = getCrisisReason(nextStats);

  return {
    ...player,
    stats: nextStats,
    missedRounds: {
      ...(player.missedRounds || {}),
      [roundNum]: true
    },
    crisis,
    eliminatedAtRound: crisis ? roundNum : player.eliminatedAtRound,
    updatedAt: Date.now()
  };
}

export default function App() {
  const [tgWebApp, setTgWebApp] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [identity] = useState(() => detectTelegramUser());
  const isConfiguredAdmin = useMemo(
    () => ADMIN_IDS.map(String).includes(String(identity.id)) || ADMIN_IDS.includes(identity.numericId),
    [identity]
  );

  // Состояния админки и авторизации
  const [role, setRole] = useState('player'); // 'player' | 'admin'
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const [gameState, setGameState] = useState(() => {
    try {
      const raw = localStorage.getItem(LOCAL_SYNC_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return { ...INITIAL_GAME_STATE, ...parsed, players: parsed.players || {} };
      }
    } catch (_) {}
    return INITIAL_GAME_STATE;
  });

  const [playerNameInput, setPlayerNameInput] = useState(identity.name);
  const [toast, setToast] = useState(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const penaltyAppliedKeyRef = useRef('');

  const showToast = useCallback((msg, tone = 'info') => {
    setToast({ msg, tone });
    setTimeout(() => setToast(null), 3200);
  }, []);

  // Тик таймера во время активного раунда
  useEffect(() => {
    if (gameState.status !== 'active') return;
    const interval = setInterval(() => {
      setNowTick(Date.now());
    }, 250);
    return () => clearInterval(interval);
  }, [gameState.status]);

  // Telegram Mini App
  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (tg) {
      setTgWebApp(tg);
      try {
        tg.ready();
        tg.expand();
        const handleFsChanged = () => {
          setIsFullscreen(Boolean(tg.isFullscreen));
        };
        tg.onEvent?.('fullscreenChanged', handleFsChanged);
        return () => tg.offEvent?.('fullscreenChanged', handleFsChanged);
      } catch (_) {}
    }
  }, []);

  useEffect(() => {
    const onFs = () => {
      const tgFs = Boolean(window.Telegram?.WebApp?.isFullscreen);
      const domFs = Boolean(document.fullscreenElement);
      setIsFullscreen(tgFs || domFs);
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    const tg = window.Telegram?.WebApp;
    try {
      tg?.expand?.();
      if (tg && typeof tg.requestFullscreen === 'function' && typeof tg.exitFullscreen === 'function') {
        if (tg.isFullscreen) {
          await tg.exitFullscreen();
        } else {
          await tg.requestFullscreen();
        }
        setIsFullscreen(Boolean(tg.isFullscreen));
        return;
      }
    } catch (_) {}

    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch (_) {
      setIsFullscreen(prev => !prev);
    }
  };

  // Синхронизация состояния (Firestore / LocalStorage)
  useEffect(() => {
    if (isFirebaseConfigured && db) {
      const docRef = doc(db, 'labor_tactics_game', 'main_session');
      const unsub = onSnapshot(
        docRef,
        (snap) => {
          if (snap.exists()) {
            const remote = snap.data();
            const merged = {
              ...INITIAL_GAME_STATE,
              ...remote,
              players: remote.players || {}
            };
            setGameState(merged);
            try {
              localStorage.setItem(LOCAL_SYNC_KEY, JSON.stringify(merged));
            } catch (_) {}
          } else {
            setDoc(docRef, INITIAL_GAME_STATE).catch(() => {});
          }
        },
        () => {
          showToast('Ошибка связи с Firestore, работаем локально', 'error');
        }
      );
      return () => unsub();
    }

    const syncFromStorage = () => {
      try {
        const raw = localStorage.getItem(LOCAL_SYNC_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          setGameState({ ...INITIAL_GAME_STATE, ...parsed, players: parsed.players || {} });
        }
      } catch (_) {}
    };

    const onStorage = (e) => {
      if (e.key === LOCAL_SYNC_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setGameState({ ...INITIAL_GAME_STATE, ...parsed, players: parsed.players || {} });
        } catch (_) {}
      }
    };

    let bc = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(CHANNEL_NAME);
      bc.onmessage = (ev) => {
        if (ev.data?.type === 'STATE_UPDATE' && ev.data?.payload) {
          setGameState(ev.data.payload);
        }
      };
    }

    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', syncFromStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', syncFromStorage);
      if (bc) bc.close();
    };
  }, [showToast]);

  const persistGameState = useCallback(async (nextState) => {
    const stamped = { ...nextState, updatedAt: Date.now() };
    setGameState(stamped);
    try {
      localStorage.setItem(LOCAL_SYNC_KEY, JSON.stringify(stamped));
    } catch (_) {}

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel(CHANNEL_NAME);
        bc.postMessage({ type: 'STATE_UPDATE', payload: stamped });
        bc.close();
      } catch (_) {}
    }

    if (isFirebaseConfigured && db) {
      try {
        const docRef = doc(db, 'labor_tactics_game', 'main_session');
        await setDoc(docRef, stamped);
      } catch (_) {
        showToast('Не удалось записать в Firestore', 'error');
      }
    }
  }, [showToast]);

  // Расчёт оставшегося времени (45 секунд на вопрос)
  const timeLeftSec = useMemo(() => {
    if (gameState.status !== 'active' || !gameState.roundStartedAt) return ROUND_DURATION_SEC;
    const elapsedSec = Math.floor((nowTick - gameState.roundStartedAt) / 1000);
    return Math.max(0, ROUND_DURATION_SEC - elapsedSec);
  }, [gameState.status, gameState.roundStartedAt, nowTick]);

  const isTimeUp = gameState.status === 'active' && timeLeftSec <= 0;

  // Автоштраф за бездействие, когда вышло 45 сек на раунд
  useEffect(() => {
    if (!isTimeUp || !gameState.roundStartedAt) return;
    const roundKey = `${gameState.round}_${gameState.roundStartedAt}`;
    if (penaltyAppliedKeyRef.current === roundKey) return;

    const currentP = gameState.players?.[identity.id];
    if (!currentP || currentP.crisis || currentP.choices?.[gameState.round] || currentP.missedRounds?.[gameState.round]) {
      penaltyAppliedKeyRef.current = roundKey;
      return;
    }

    penaltyAppliedKeyRef.current = roundKey;
    const penalized = applyMissedRoundPenalty(currentP, gameState.round);
    persistGameState({
      ...gameState,
      players: {
        ...gameState.players,
        [identity.id]: penalized
      }
    });

    if (penalized.crisis) {
      showToast(`Время вышло! Штраф ${AFK_PENALTY_PER_STAT}% по шкалам — кризис (${penalized.crisis.label}).`, 'error');
    } else {
      showToast(`Время вышло! За бездействие начислен штраф ${AFK_PENALTY_PER_STAT}% по всем шкалам.`, 'error');
    }
  }, [isTimeUp, gameState, identity.id, persistGameState, showToast]);

  const currentRoundObj = ROUNDS[Math.min(Math.max(gameState.round - 1, 0), TOTAL_ROUNDS - 1)];
  const currentPlayer = gameState.players[identity.id] || null;

  // Обработка попытки входа в Админ-панель
  const handleToggleRoleClick = (targetRole) => {
    if (targetRole === 'admin') {
      if (isConfiguredAdmin) {
        setRole('admin');
        showToast('Вход выполнен (Admin ID)', 'success');
      } else {
        setPasswordInput('');
        setPasswordError('');
        setShowPasswordModal(true);
      }
    } else {
      setRole('player');
    }
  };

  const handlePasswordSubmit = (e) => {
    e.preventDefault();
    if (passwordInput === ADMIN_SECRET_PASSWORD) {
      setRole('admin');
      setShowPasswordModal(false);
      setPasswordInput('');
      setPasswordError('');
      showToast('Авторизация успешна. Панель админа открыта.', 'success');
    } else {
      setPasswordError('Неверный пароль администратора');
    }
  };

  // Регистрация / обновление имени игрока в лобби
  const handleJoinOrRename = (e) => {
    e.preventDefault();
    const cleanName = (playerNameInput || '').trim() || identity.name;
    const base = currentPlayer || createFreshPlayer({ ...identity, name: cleanName });
    const updatedPlayer = {
      ...base,
      name: cleanName,
      updatedAt: Date.now()
    };
    persistGameState({
      ...gameState,
      players: {
        ...gameState.players,
        [identity.id]: updatedPlayer
      }
    });
    showToast(`Вы в списке участников как «${cleanName}»`, 'success');
  };

  // Админ: удалить одного игрока из лобби
  const handleRemovePlayer = (playerId, playerName) => {
    const nextPlayers = { ...(gameState.players || {}) };
    delete nextPlayers[playerId];
    persistGameState({
      ...gameState,
      players: nextPlayers
    });
    showToast(`Игрок «${playerName}» удалён из лобби`, 'info');
  };

  // Админ: удалить всех игроков из лобби
  const handleClearLobby = () => {
    persistGameState({
      ...gameState,
      players: {}
    });
    showToast('Список игроков в лобби очищен', 'info');
  };

  // Спец-действия
  const handleUseSurvey = () => {
    if (!currentPlayer || currentPlayer.crisis || gameState.status !== 'active' || isTimeUp) return;
    if (currentPlayer.specials.survey) return;
    if (currentPlayer.choices?.[gameState.round]) {
      showToast('Опрос нужно запускать до выбора ответа в текущем раунде', 'error');
      return;
    }

    const updatedPlayer = {
      ...currentPlayer,
      specials: { ...currentPlayer.specials, survey: true },
      activeSurveyRound: gameState.round,
      nextMoodHalved: true,
      updatedAt: Date.now()
    };

    persistGameState({
      ...gameState,
      players: { ...gameState.players, [identity.id]: updatedPlayer }
    });
    showToast('«Опрос команды»: риски раунда открыты, просадка Настроя снижена вдвое', 'success');
  };

  const handleUseBoost = () => {
    if (!currentPlayer || currentPlayer.crisis || gameState.status !== 'active' || isTimeUp) return;
    if (currentPlayer.specials.boost) return;

    const updatedPlayer = {
      ...currentPlayer,
      specials: { ...currentPlayer.specials, boost: true },
      nextProductivityBonus: 6,
      updatedAt: Date.now()
    };

    persistGameState({
      ...gameState,
      players: { ...gameState.players, [identity.id]: updatedPlayer }
    });
    showToast('«Прокачка» готова: +6% к следующему плюсу Выработки', 'success');
  };

  const handleUseReboot = () => {
    if (!currentPlayer || currentPlayer.crisis || gameState.status !== 'active' || isTimeUp) return;
    if (currentPlayer.specials.reboot) return;

    const nextMood = clampStat(currentPlayer.stats.mood + 15);
    const updatedPlayer = {
      ...currentPlayer,
      stats: { ...currentPlayer.stats, mood: nextMood },
      specials: { ...currentPlayer.specials, reboot: true },
      updatedAt: Date.now()
    };

    persistGameState({
      ...gameState,
      players: { ...gameState.players, [identity.id]: updatedPlayer }
    });
    showToast('«Перезагрузка»: Настрой восстановлен на +15%', 'success');
  };

  const handleChooseOption = (option) => {
    if (gameState.status !== 'active') return;
    if (isTimeUp) {
      showToast('Время на этот вопрос (45 сек) вышло!', 'error');
      return;
    }
    const basePlayer = currentPlayer || createFreshPlayer({ ...identity, name: (playerNameInput || '').trim() || identity.name });
    if (basePlayer.crisis) {
      showToast('Вы выбыли из-за кризиса. Ожидайте финала или сброса игры.', 'error');
      return;
    }
    if (basePlayer.choices?.[gameState.round]) {
      showToast('Вы уже сделали ход в этом раунде', 'info');
      return;
    }

    const rawProd = option.effects.productivity || 0;
    let prodDelta = rawProd;
    let consumedBoost = false;
    if (rawProd > 0 && (basePlayer.nextProductivityBonus || 0) > 0) {
      prodDelta = rawProd + basePlayer.nextProductivityBonus;
      consumedBoost = true;
    }

    const rawMood = option.effects.mood || 0;
    let moodDelta = rawMood;
    let consumedSurveyHalf = false;
    if (rawMood < 0 && basePlayer.nextMoodHalved) {
      moodDelta = Math.round(rawMood / 2);
      consumedSurveyHalf = true;
    }

    const budgetDelta = option.effects.budget || 0;
    const repDelta = option.effects.reputation || 0;

    const nextStats = {
      budget: clampStat(basePlayer.stats.budget + budgetDelta),
      productivity: clampStat(basePlayer.stats.productivity + prodDelta),
      mood: clampStat(basePlayer.stats.mood + moodDelta),
      reputation: clampStat(basePlayer.stats.reputation + repDelta)
    };

    const crisis = getCrisisReason(nextStats);

    const updatedPlayer = {
      ...basePlayer,
      stats: nextStats,
      nextMoodHalved: consumedSurveyHalf ? false : basePlayer.nextMoodHalved,
      nextProductivityBonus: consumedBoost ? 0 : basePlayer.nextProductivityBonus,
      choices: {
        ...(basePlayer.choices || {}),
        [gameState.round]: option.key
      },
      crisis,
      eliminatedAtRound: crisis ? gameState.round : basePlayer.eliminatedAtRound,
      updatedAt: Date.now()
    };

    persistGameState({
      ...gameState,
      players: {
        ...gameState.players,
        [identity.id]: updatedPlayer
      }
    });

    if (crisis) {
      showToast(`Кризис (${crisis.label})! Показатель упал до 0%.`, 'error');
    } else {
      showToast(`Раунд ${gameState.round}: выбран вариант ${option.key}`, 'success');
    }
  };

  // Админ: Начать игру из лобби
  const handleStartGame = () => {
    const startTs = Date.now();
    penaltyAppliedKeyRef.current = '';
    setNowTick(startTs);
    persistGameState({
      ...gameState,
      round: 1,
      status: 'active',
      roundStartedAt: startTs
    });
    showToast('Игра началась! Раунд 1 — 45 секунд на ответ.', 'success');
  };

  // Применяем штраф всем неответившим в текущем раунде при переходе/завершении от админа
  const getPlayersWithRoundPenalties = useCallback((playersObj, roundNum) => {
    const updated = {};
    Object.entries(playersObj || {}).forEach(([pid, p]) => {
      updated[pid] = applyMissedRoundPenalty(p, roundNum);
    });
    return updated;
  }, []);

  // Админ: Следующий раунд
  const handleNextRound = () => {
    if (gameState.status !== 'active') return;
    const penalizedPlayers = getPlayersWithRoundPenalties(gameState.players, gameState.round);

    if (gameState.round >= TOTAL_ROUNDS) {
      persistGameState({
        ...gameState,
        status: 'finished',
        roundStartedAt: null,
        players: penalizedPlayers
      });
      showToast('Все 10 раундов завершены — открыт финал!', 'success');
      return;
    }
    const nextR = gameState.round + 1;
    const startTs = Date.now();
    penaltyAppliedKeyRef.current = '';
    setNowTick(startTs);
    persistGameState({
      ...gameState,
      round: nextR,
      roundStartedAt: startTs,
      players: penalizedPlayers
    });
    showToast(`Раунд ${nextR} из ${TOTAL_ROUNDS} начался (45 сек.)`, 'info');
  };

  // Админ: Сбросить игру в лобби
  const handleResetGame = () => {
    penaltyAppliedKeyRef.current = '';
    const resetPlayers = {};
    Object.entries(gameState.players || {}).forEach(([pid, p]) => {
      resetPlayers[pid] = createFreshPlayer({
        id: p.id || pid,
        name: p.name || `Игрок ${pid}`
      });
    });

    persistGameState({
      round: 1,
      status: 'lobby',
      roundStartedAt: null,
      players: resetPlayers
    });
    showToast('Игра сброшена: участники переведены в лобби ожидания', 'info');
  };

  const playersList = useMemo(() => {
    return Object.values(gameState.players || {}).map(p => ({
      ...p,
      index: calcIndex(p.stats)
    }));
  }, [gameState.players]);

  const sortedLeaderboard = useMemo(() => {
    return [...playersList].sort((a, b) => {
      if (!a.crisis && b.crisis) return -1;
      if (a.crisis && !b.crisis) return 1;
      return b.index - a.index;
    });
  }, [playersList]);

  const statsSummary = useMemo(() => {
    const total = playersList.length;
    const inCrisis = playersList.filter(p => Boolean(p.crisis)).length;
    const activeCount = total - inCrisis;
    const avgIndex = total > 0
      ? Math.round((playersList.reduce((acc, p) => acc + p.index, 0) / total) * 10) / 10
      : 70;
    const movedInRound = playersList.filter(p => Boolean(p.choices?.[gameState.round])).length;

    return { total, activeCount, inCrisis, avgIndex, movedInRound };
  }, [playersList, gameState.round]);

  const isLobby = gameState.status === 'lobby';
  const showFinalScreen = gameState.status === 'finished';
  const myCrisis = currentPlayer?.crisis || null;
  const myIndex = currentPlayer ? calcIndex(currentPlayer.stats) : 70;
  const myArchetype = getArchetype(myIndex, myCrisis);
  const myRoundChoice = currentPlayer?.choices?.[gameState.round] || null;
  const myMissedRound = Boolean(currentPlayer?.missedRounds?.[gameState.round]);
  const surveyRevealedHere = currentPlayer?.activeSurveyRound === gameState.round;
  const timerPercent = Math.round((timeLeftSec / ROUND_DURATION_SEC) * 100);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-14">
      {!isFirebaseConfigured && (
        <div className="bg-amber-500 text-white text-xs sm:text-sm py-2 px-4 text-center font-medium">
          Локальный демо-режим: проверь ключи Firebase в файле <code className="bg-amber-600 px-1.5 py-0.5 rounded">src/firebaseConfig.js</code>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 max-w-sm px-4 py-3 rounded-2xl shadow-xl border text-xs sm:text-sm font-medium transition-all ${
            toast.tone === 'error'
              ? 'bg-rose-950/95 border-rose-500/50 text-rose-100'
              : toast.tone === 'success'
              ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100'
              : 'bg-slate-900/95 border-slate-700 text-slate-100'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Верхняя панель */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur border-b border-slate-800">
        <div className="board-container mx-auto px-4 mobile-compact-pad py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center text-slate-950 font-black shrink-0 shadow">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-bold text-sm sm:text-base tracking-tight truncate">
                  Экономика и социология труда
                </h1>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                  {isLobby
                    ? 'Лобби ожидания'
                    : showFinalScreen
                    ? 'Финал (10/10)'
                    : `Раунд ${gameState.round}/${TOTAL_ROUNDS}`}
                </span>
                {gameState.status === 'active' && (
                  <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                    timeLeftSec <= 10
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                      : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                  }`}>
                    <Timer className="w-3 h-3" />
                    {timeLeftSec} сек
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 truncate">
                {currentPlayer ? currentPlayer.name : identity.name} • {role === 'admin' ? '👑 Админ' : 'Игрок'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Переключатель роли Игрок / Админ */}
            <div className="inline-flex items-center bg-slate-800 p-1 rounded-xl border border-slate-700 text-xs">
              <button
                type="button"
                onClick={() => handleToggleRoleClick('player')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition ${
                  role === 'player'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                Игрок
              </button>
              <button
                type="button"
                onClick={() => handleToggleRoleClick('admin')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition ${
                  role === 'admin'
                    ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Crown className="w-3.5 h-3.5" />
                Админ
              </button>
            </div>

            {/* Кнопка полноэкранного режима */}
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Выйти из полноэкранного режима' : 'Полноэкранный режим'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Свернуть' : 'На весь экран'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="board-container mx-auto px-4 mobile-compact-pad pt-5 space-y-5">
        {role === 'admin' ? (
          /* ================= ЭКРАН 👑 ГЛАВНОГО АДМИНА ================= */
          <div className="space-y-5">
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                    <Crown className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-bold text-base sm:text-lg text-white">
                      Панель Главного Админа
                    </h2>
                    <p className="text-xs text-slate-400">
                      {isLobby
                        ? 'Игроки собираются в лобби. Вопросы скрыты у всех до старта.'
                        : `Штраф за молчание по таймеру: ${AFK_PENALTY_PER_STAT}% по всем 4 шкалам`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  {isLobby ? (
                    <button
                      type="button"
                      onClick={handleStartGame}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition shadow-lg shadow-emerald-500/20"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      Начать игру ({statsSummary.total} чел.)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleNextRound}
                      disabled={showFinalScreen}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 transition shadow-sm"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      {gameState.round >= TOTAL_ROUNDS ? 'Завершить игру (Финал)' : 'Следующий раунд'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleResetGame}
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 transition"
                  >
                    <RotateCcw className="w-4 h-4" />
                    В лобби (Сброс)
                  </button>
                </div>
              </div>

              {/* Сводка */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                  <div className="text-xs text-slate-400">Этап / Таймер</div>
                  <div className="text-xl sm:text-2xl font-extrabold text-white mt-0.5">
                    {isLobby
                      ? 'Лобби'
                      : showFinalScreen
                      ? 'Финал'
                      : `${gameState.round} / ${TOTAL_ROUNDS}`}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {gameState.status === 'active'
                      ? `Осталось: ${timeLeftSec} сек • Ход: ${statsSummary.movedInRound}/${statsSummary.total}`
                      : 'Ожидание команды старта'}
                  </div>
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                  <div className="text-xs text-slate-400">Всего участников</div>
                  <div className="text-xl sm:text-2xl font-extrabold text-indigo-300 mt-0.5">
                    {statsSummary.total}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Подключено к игре</div>
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                  <div className="text-xs text-slate-400">В строю / в кризисе</div>
                  <div className="text-xl sm:text-2xl font-extrabold mt-0.5 flex items-baseline gap-1.5">
                    <span className="text-emerald-400">{statsSummary.activeCount}</span>
                    <span className="text-slate-600 text-base">/</span>
                    <span className="text-rose-400">{statsSummary.inCrisis}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">0% по шкале = вылет</div>
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                  <div className="text-xs text-slate-400">Средний индекс</div>
                  <div className="text-xl sm:text-2xl font-extrabold text-cyan-300 mt-0.5">
                    {statsSummary.avgIndex}%
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">По 4 шкалам группы</div>
                </div>
              </div>
            </section>

            {isLobby ? (
              <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-base flex items-center gap-2">
                    <Users className="w-4 h-4 text-indigo-400" />
                    Игроки в лобби
                  </h3>
                  <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-amber-300/90">
                      <EyeOff className="w-3.5 h-3.5" />
                      Вопросы скрыты до нажатия «Начать игру»
                    </span>
                    <span>{sortedLeaderboard.length} чел.</span>
                    {sortedLeaderboard.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearLobby}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Очистить лобби
                      </button>
                    )}
                  </div>
                </div>

                {sortedLeaderboard.length === 0 ? (
                  <div className="bg-slate-950/60 border border-dashed border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400">
                    Пока никто не зашёл в лобби. Подождите, пока игроки введут имена и нажмут «Войти в лобби».
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {sortedLeaderboard.map((p, idx) => (
                      <div
                        key={p.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-slate-800 text-slate-200 font-bold text-xs flex items-center justify-center shrink-0">
                            #{idx + 1}
                          </span>
                          <span className="font-semibold text-sm text-white truncate">
                            {p.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                            Готов
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemovePlayer(p.id, p.name)}
                            title={`Удалить «${p.name}» из лобби`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <section className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 h-fit">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                      Ситуация раунда №{currentRoundObj.id}
                    </span>
                    <span className="text-xs text-slate-400">{currentRoundObj.title}</span>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    «{currentRoundObj.situation}»
                  </p>
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    {currentRoundObj.options.map(opt => (
                      <div
                        key={opt.key}
                        className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 text-xs"
                      >
                        <div className="font-semibold text-slate-100">
                          {opt.key}. {opt.text}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-base flex items-center gap-2">
                      <Users className="w-4 h-4 text-indigo-400" />
                      Живой рейтинг участников
                    </h3>
                    <span className="text-xs text-slate-400">
                      {sortedLeaderboard.length} чел.
                    </span>
                  </div>

                  {sortedLeaderboard.length === 0 ? (
                    <div className="bg-slate-950/60 border border-dashed border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400">
                      Участников пока нет.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {sortedLeaderboard.map((p, idx) => {
                        const pickedNow = p.choices?.[gameState.round];
                        const missedNow = Boolean(p.missedRounds?.[gameState.round]);
                        return (
                          <div
                            key={p.id}
                            className={`rounded-xl border p-3.5 transition ${
                              p.crisis
                                ? 'bg-rose-950/25 border-rose-500/40'
                                : 'bg-slate-950/60 border-slate-800'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-7 h-7 rounded-lg bg-slate-800 text-slate-200 font-bold text-xs flex items-center justify-center shrink-0">
                                  #{idx + 1}
                                </span>
                                <div className="min-w-0">
                                  <div className="font-semibold text-sm text-white truncate flex items-center gap-2">
                                    <span>{p.name}</span>
                                    {p.crisis ? (
                                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 font-semibold">
                                        {p.crisis.label}
                                      </span>
                                    ) : pickedNow ? (
                                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                        Выбор: {pickedNow}
                                      </span>
                                    ) : missedNow ? (
                                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30">
                                        Штраф {AFK_PENALTY_PER_STAT}% (не ответил)
                                      </span>
                                    ) : (
                                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                                        Думает...
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="text-right">
                                <span className="text-xs text-slate-400 mr-1.5">Индекс:</span>
                                <span className="font-extrabold text-sm sm:text-base text-cyan-300">
                                  {p.index}%
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-2.5 border-t border-slate-800/80 text-xs">
                              <div className="flex items-center justify-between bg-slate-900/90 px-2.5 py-1.5 rounded-lg">
                                <span className="text-slate-400">Бюджет</span>
                                <span className={`font-bold ${p.stats.budget === 0 ? 'text-rose-400' : 'text-slate-100'}`}>
                                  {p.stats.budget}%
                                </span>
                              </div>
                              <div className="flex items-center justify-between bg-slate-900/90 px-2.5 py-1.5 rounded-lg">
                                <span className="text-slate-400">Выработка</span>
                                <span className={`font-bold ${p.stats.productivity === 0 ? 'text-rose-400' : 'text-slate-100'}`}>
                                  {p.stats.productivity}%
                                </span>
                              </div>
                              <div className="flex items-center justify-between bg-slate-900/90 px-2.5 py-1.5 rounded-lg">
                                <span className="text-slate-400">Настрой</span>
                                <span className={`font-bold ${p.stats.mood === 0 ? 'text-rose-400' : 'text-slate-100'}`}>
                                  {p.stats.mood}%
                                </span>
                              </div>
                              <div className="flex items-center justify-between bg-slate-900/90 px-2.5 py-1.5 rounded-lg">
                                <span className="text-slate-400">Репутация</span>
                                <span className={`font-bold ${p.stats.reputation === 0 ? 'text-rose-400' : 'text-slate-100'}`}>
                                  {p.stats.reputation}%
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        ) : isLobby ? (
          /* ================= ЭКРАН ЛОББИ ДЛЯ ИГРОКОВ (ВОПРОСЫ СКРЫТЫ) ================= */
          <div className="max-w-2xl mx-auto space-y-5 pt-2">
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-300 shrink-0">
                  <Hourglass className="w-6 h-6 animate-pulse" />
                </div>
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    Ожидание старта от ведущего
                  </span>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                    Лобби игроков
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                    Укажите своё имя и фамилию, чтобы занять место. Вопросы откроются автоматически, как только администратор запустит игру. На каждый вопрос даётся <strong className="text-slate-200">45 секунд</strong>, а за пропуск без ответа начисляется штраф <strong className="text-rose-300">{AFK_PENALTY_PER_STAT}%</strong> по всем шкалам.
                  </p>
                </div>
              </div>

              <form onSubmit={handleJoinOrRename} className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <input
                  type="text"
                  value={playerNameInput}
                  onChange={(e) => setPlayerNameInput(e.target.value)}
                  placeholder="Введите имя и фамилию..."
                  className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold text-white transition shrink-0 shadow-sm"
                >
                  <UserCheck className="w-4 h-4" />
                  {currentPlayer ? 'Обновить имя' : 'Войти в лобби'}
                </button>
              </form>

              <div className="space-y-2.5 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-indigo-400" />
                    Участники в лобби
                  </span>
                  <span>Всего: {playersList.length} чел.</span>
                </div>

                {playersList.length === 0 ? (
                  <div className="bg-slate-950/60 border border-dashed border-slate-800 rounded-xl p-6 text-center text-xs sm:text-sm text-slate-400">
                    Список пока пуст — нажмите «Войти в лобби», чтобы появиться здесь первым.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
                    {playersList.map((p, idx) => {
                      const isMe = p.id === identity.id;
                      return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm ${
                            isMe
                              ? 'bg-indigo-950/45 border-indigo-500/40 text-white'
                              : 'bg-slate-950/60 border-slate-800 text-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-bold text-slate-500">#{idx + 1}</span>
                            <span className="font-semibold truncate">{p.name}</span>
                          </div>
                          {isMe ? (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 shrink-0">
                              Это вы
                            </span>
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="В сети" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>
        ) : showFinalScreen ? (
          /* ================= ЭКРАН ФИНАЛА (ПОСЛЕ 10-ГО РАУНДА) ================= */
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-7 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                  <Award className="w-3.5 h-3.5" />
                  Итоги 10 раундов • {myArchetype.badge}
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                  {myArchetype.title}
                </h2>
                <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
                  {myArchetype.description}
                </p>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-2xl px-5 py-4 text-center shrink-0">
                <div className="text-xs text-slate-400">Итоговый индекс</div>
                <div className="text-3xl sm:text-4xl font-black text-cyan-300 mt-1">
                  {currentPlayer ? `${myIndex}%` : '—'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Среднее по 4 шкалам</div>
              </div>
            </div>

            {currentPlayer ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: 'Бюджет', val: currentPlayer.stats.budget, icon: Wallet },
                  { label: 'Выработка', val: currentPlayer.stats.productivity, icon: TrendingUp },
                  { label: 'Настрой', val: currentPlayer.stats.mood, icon: Smile },
                  { label: 'Репутация', val: currentPlayer.stats.reputation, icon: HeartHandshake }
                ].map(item => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="bg-slate-950/70 border border-slate-800 rounded-xl p-4">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>{item.label}</span>
                        <Icon className="w-4 h-4 text-indigo-400" />
                      </div>
                      <div className={`text-2xl font-extrabold mt-1.5 ${item.val === 0 ? 'text-rose-400' : 'text-white'}`}>
                        {item.val}%
                      </div>
                      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden mt-2">
                        <div
                          className={`h-full transition-all ${item.val === 0 ? 'bg-rose-500' : 'bg-indigo-500'}`}
                          style={{ width: `${item.val}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-slate-400">Вы не делали ходов в этой партии.</p>
            )}

            {myCrisis && (
              <div className="bg-rose-950/40 border border-rose-500/40 rounded-2xl p-4 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-rose-100">
                  <strong>Кризисный вылет ({myCrisis.label}):</strong> {myCrisis.detail}
                </div>
              </div>
            )}

            <div className="space-y-3 pt-2">
              <h3 className="font-bold text-base text-white">Таблица результатов участников</h3>
              <div className="space-y-2">
                {sortedLeaderboard.map((p, idx) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-3 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-bold text-slate-400 w-6">#{idx + 1}</span>
                      <span className="font-semibold text-white truncate">{p.name}</span>
                      {p.crisis && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300">
                          {p.crisis.label}
                        </span>
                      )}
                    </div>
                    <span className="font-extrabold text-cyan-300">{p.index}%</span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        ) : (
          /* ================= АКТИВНЫЙ ЭКРАН ИГРОКА (ВО ВРЕМЯ РАУНДА) ================= */
          <div className="space-y-5">
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5">
              <form onSubmit={handleJoinOrRename} className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-300 shrink-0">
                    <Shield className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Участник игры</div>
                    <div className="text-sm font-bold text-white">
                      {currentPlayer ? currentPlayer.name : identity.name}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-1 sm:flex-initial max-w-md w-full sm:w-auto">
                  <input
                    type="text"
                    value={playerNameInput}
                    onChange={(e) => setPlayerNameInput(e.target.value)}
                    placeholder="Ваше имя или фамилия..."
                    className="flex-1 sm:w-52 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs sm:text-sm font-semibold text-white border border-slate-700 transition shrink-0"
                  >
                    {currentPlayer ? 'Обновить' : 'Войти'}
                  </button>
                </div>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-800">
                {[
                  { key: 'budget', label: 'Бюджет', crisisName: 'Банкротство', icon: Wallet, barClass: 'bg-emerald-500' },
                  { key: 'productivity', label: 'Выработка', crisisName: 'Провал плана', icon: TrendingUp, barClass: 'bg-indigo-500' },
                  { key: 'mood', label: 'Настрой', crisisName: 'Забастовка', icon: Smile, barClass: 'bg-amber-400' },
                  { key: 'reputation', label: 'Репутация', crisisName: 'Кризис доверия', icon: HeartHandshake, barClass: 'bg-cyan-400' }
                ].map(item => {
                  const val = currentPlayer ? currentPlayer.stats[item.key] : 70;
                  const Icon = item.icon;
                  const isZero = val <= 0;
                  const isLow = val > 0 && val <= 25;

                  return (
                    <div
                      key={item.key}
                      className={`rounded-xl border p-3.5 transition ${
                        isZero
                          ? 'bg-rose-950/40 border-rose-500/50'
                          : isLow
                          ? 'bg-amber-950/20 border-amber-500/35'
                          : 'bg-slate-950/70 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                          <Icon className="w-3.5 h-3.5 text-slate-400" />
                          {item.label}
                        </span>
                        <span className={`font-extrabold text-sm ${isZero ? 'text-rose-400' : 'text-white'}`}>
                          {val}%
                        </span>
                      </div>

                      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden mt-2.5">
                        <div
                          className={`h-full transition-all duration-300 ${isZero ? 'bg-rose-500' : item.barClass}`}
                          style={{ width: `${val}%` }}
                        />
                      </div>

                      <div className="text-[11px] text-slate-500 mt-1.5">
                        0% → {item.crisisName}
                      </div>
                    </div>
                  );
                })}
              </div>

              {currentPlayer && (currentPlayer.nextMoodHalved || (currentPlayer.nextProductivityBonus || 0) > 0) && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {currentPlayer.nextMoodHalved && (
                    <span className="text-xs px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium">
                      Опрос команды: просадка Настроя ÷ 2
                    </span>
                  )}
                  {(currentPlayer.nextProductivityBonus || 0) > 0 && (
                    <span className="text-xs px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-medium">
                      Прокачка: +{currentPlayer.nextProductivityBonus}% к следующему плюсу Выработки
                    </span>
                  )}
                </div>
              )}
            </section>

            {myCrisis && (
              <section className="bg-rose-950/45 border border-rose-500/50 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5">
                <AlertTriangle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="font-bold text-base text-rose-200">
                    Кризисный вылет: {myCrisis.label}
                  </h3>
                  <p className="text-xs sm:text-sm text-rose-100/90 leading-relaxed">
                    {myCrisis.detail} Вы больше не делаете ходы в этой партии — следите за ходом игры или дождитесь сброса от администратора.
                  </p>
                </div>
              </section>
            )}

            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-sm sm:text-base flex items-center gap-2 text-white">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Спец-действия (по 1 разу за всю игру)
                </h2>
                <span className="text-xs text-slate-400">Тактический резерв</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={handleUseSurvey}
                  disabled={Boolean(myCrisis) || Boolean(currentPlayer?.specials?.survey) || isTimeUp}
                  className={`text-left rounded-xl border p-3.5 transition flex flex-col justify-between gap-2 ${
                    currentPlayer?.specials?.survey || isTimeUp
                      ? 'bg-slate-950/40 border-slate-800/70 opacity-55 cursor-not-allowed'
                      : 'bg-slate-950/75 border-slate-700 hover:border-amber-400/70 hover:bg-slate-900'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-white flex items-center gap-1.5">
                        <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                        Опрос команды
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                        {currentPlayer?.specials?.survey ? 'Использовано' : 'Доступно'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                      Подсвечивает скрытые риски вариантов в текущем раунде и снижает следующую просадку Настроя вдвое.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleUseBoost}
                  disabled={Boolean(myCrisis) || Boolean(currentPlayer?.specials?.boost) || isTimeUp}
                  className={`text-left rounded-xl border p-3.5 transition flex flex-col justify-between gap-2 ${
                    currentPlayer?.specials?.boost || isTimeUp
                      ? 'bg-slate-950/40 border-slate-800/70 opacity-55 cursor-not-allowed'
                      : 'bg-slate-950/75 border-slate-700 hover:border-indigo-400/70 hover:bg-slate-900'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-white flex items-center gap-1.5">
                        <Zap className="w-4 h-4 text-indigo-400" />
                        Прокачка
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                        {currentPlayer?.specials?.boost ? 'Использовано' : 'Доступно'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                      Добавляет +6% к следующему положительному изменению Выработки.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleUseReboot}
                  disabled={Boolean(myCrisis) || Boolean(currentPlayer?.specials?.reboot) || isTimeUp}
                  className={`text-left rounded-xl border p-3.5 transition flex flex-col justify-between gap-2 ${
                    currentPlayer?.specials?.reboot || isTimeUp
                      ? 'bg-slate-950/40 border-slate-800/70 opacity-55 cursor-not-allowed'
                      : 'bg-slate-950/75 border-slate-700 hover:border-emerald-400/70 hover:bg-slate-900'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-white flex items-center gap-1.5">
                        <RefreshCw className="w-4 h-4 text-emerald-400" />
                        Перезагрузка
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                        {currentPlayer?.specials?.reboot ? 'Использовано' : 'Доступно'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                      Восстанавливает Настрой на +15%.
                    </p>
                  </div>
                </button>
              </div>
            </section>

            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 font-medium flex items-center gap-1.5">
                    <Timer className={`w-3.5 h-3.5 ${timeLeftSec <= 10 ? 'text-rose-400' : 'text-cyan-400'}`} />
                    Время на ответ:
                  </span>
                  <span className={`font-extrabold ${
                    isTimeUp
                      ? 'text-rose-400'
                      : timeLeftSec <= 10
                      ? 'text-rose-400'
                      : 'text-cyan-300'
                  }`}>
                    {isTimeUp ? 'Время вышло (0 сек)' : `${timeLeftSec} сек из ${ROUND_DURATION_SEC}`}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      timeLeftSec <= 10 ? 'bg-rose-500' : 'bg-cyan-400'
                    }`}
                    style={{ width: `${timerPercent}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-indigo-400">
                    Раунд {currentRoundObj.id} из {TOTAL_ROUNDS} • {currentRoundObj.title}
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-white mt-1 leading-snug">
                    «{currentRoundObj.situation}»
                  </h2>
                </div>

                {myRoundChoice ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    <CheckCircle2 className="w-4 h-4" />
                    Выбран вариант {myRoundChoice}
                  </span>
                ) : myMissedRound || isTimeUp ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-300 border border-rose-500/30">
                    <AlertTriangle className="w-4 h-4" />
                    Время вышло • Штраф {AFK_PENALTY_PER_STAT}%
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 pt-1">
                {currentRoundObj.options.map(opt => {
                  const isChosen = myRoundChoice === opt.key;
                  const disabled = Boolean(myCrisis) || Boolean(myRoundChoice) || isTimeUp || myMissedRound;

                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleChooseOption(opt)}
                      className={`text-left rounded-2xl border p-4 transition flex flex-col justify-between gap-3 ${
                        isChosen
                          ? 'bg-indigo-950/50 border-indigo-400 ring-2 ring-indigo-500/30'
                          : disabled
                          ? 'bg-slate-950/45 border-slate-800/80 opacity-65 cursor-not-allowed'
                          : 'bg-slate-950/75 border-slate-800 hover:border-indigo-400 hover:bg-slate-900/90'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="w-7 h-7 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-extrabold text-xs flex items-center justify-center">
                            {opt.key}
                          </span>
                          {!disabled && <ChevronRight className="w-4 h-4 text-slate-500" />}
                        </div>

                        <div className="font-semibold text-sm sm:text-base text-white leading-snug">
                          {opt.text}
                        </div>

                        {surveyRevealedHere && (
                          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-2.5 text-xs text-amber-200 leading-relaxed">
                            <strong className="text-amber-300">Риск (Опрос команды):</strong> {opt.riskHint}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Модалка ввода пароля администратора */}
      {showPasswordModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400 font-bold">
                <Lock className="w-4 h-4" />
                <h3>Режим Главного Админа</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Для доступа к управлению лобби, раундами и сводному рейтингу введите секретный пароль администратора:
            </p>
            <form onSubmit={handlePasswordSubmit} className="space-y-3">
              <input
                type="password"
                placeholder="Введи пароль..."
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                autoFocus
              />
              {passwordError && (
                <p className="text-xs text-rose-400 font-medium">{passwordError}</p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:bg-slate-800 transition"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition"
                >
                  Подтвердить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
