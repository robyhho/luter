export interface TopicWord {
  text: string // simplified Chinese, exactly as CC-CEDICT spells it
  hsk: 1 | 2 | 3 | null
  core: boolean // core words start as known when the learner says they can handle the topic; others are stretch words
}

export interface Topic {
  id: string
  label: string
  /** Who the tutor is and where, written as the start of the system prompt. */
  scene: string
  /** How the tutor opens, the last line of the system prompt. */
  opening: string
  /** Topic ids the learner can branch into once this one is solid. */
  neighbours: string[]
  /** Only 'basics', which every learner knows from onboarding on. */
  hidden?: boolean
  words: TopicWord[]
}

export const BASICS_TOPIC_ID = 'basics'

type Level = 1 | 2 | 3

// One level per word keeps hsk identical wherever a word appears, since the seed has a single hsk column per word.
const levelLists: Record<Level, string> = {
  1: `我 你 他 她 它 我们 你们 他们 这 那 谁 什么 哪 怎么 几 多少 是 的 了 吗 呢 不 没 没有 有 很 也 都 和 在 好 对 吧 啊 个
一 二 三 四 五 六 七 八 九 十 零 两 请 谢谢 对不起 没关系 再见 你好 想 要 会 可以 能 太 里
吃 喝 米饭 茶 水 好吃 碗 杯 菜 饭 点
老师 学生 学校 同学 学习 书 写 说 听 汉语 中文 英文 今天 明天 喜欢 星期 课
家 爸爸 妈妈 哥哥 姐姐 弟弟 妹妹 儿子 女儿 朋友 名字 叫 岁 住 工作 人 口 大 小 狗 猫 医生
买 卖 块 苹果 东西 钱 给 少 多 衣服 商店 水果
爱 看 电影 打 玩 做 电视 音乐
星期六 星期天 上午 下午 晚上 去 一起 吃饭 回
天气 下雨 雨 天 昨天
冷 热 来 哪儿 这儿 那儿 前面 后面 车 走 开 坐 到
现在 分钟 月 号 年 早上 中午 时候 什么时候 时间
公司 医院 忙 电脑 电话`,
  2: `上课 下课 面条 饺子 包子 可乐 咖啡 牛奶 鸡蛋 啤酒 肉 鱼 饭店 饿 服务员
作业 考试 难 容易 问 教室 字 懂 问题 知道 读
爷爷 奶奶 孩子 家人
便宜 香蕉 斤 还 别的 西瓜 件 鞋 新 贵 白 红 黑 一共
爱好 唱歌 跑步 游泳 做饭 足球 篮球 跳舞 游戏 旅游 好玩 常常 有时候 运动 歌
周末 公园 休息 见面 先 一下 有空 睡觉
下雪 雪 晴天 阴天 刮风 风 有点儿 春天 夏天 秋天 冬天 季节 太阳 度 外面 最 比
远 近 左边 右边 地铁 公交车 出租车 小时 停 机场 火车站 旁边 请问 快 慢 路
周 每天 以前 以后 早 晚 刻 已经 半 生日
累 上班 下班 同事 老板 办公室 开会 经理 司机 工人
为什么 因为 所以 就 但是 一点儿`,
  3: `渴 辣 甜 菜单 筷子 汤 果汁 蛋糕 面包 饮料
复习 练习 句子 词典 汉字 努力 认真 年级 成绩 准备
丈夫 妻子 父母 叔叔 阿姨 兄弟 姐妹 结婚 年轻 老人 照片
超市 市场 打折 试 颜色 现金 付 重 新鲜
画画 兴趣 比赛 锻炼 爬山 钢琴 骑 自行车 参加
打算 然后 安排 计划 聚会 逛街 旅行 可能 邀请
暖和 凉快 伞 云 温度 空气 比较 天气预报 变化
路口 红绿灯 一直 马路 地图 堵车 附近 迷路 地址
日期 春节 马上 准时 迟到 提前 终于 经常
律师 警察 护士 会议 工资 面试 经验 加班 请假 辞职`,
}

const levels = new Map<string, Level>()
for (const [level, list] of Object.entries(levelLists)) {
  for (const text of list.split(/\s+/)) {
    if (levels.has(text)) throw new Error(`${text} is listed at two HSK levels`)
    levels.set(text, Number(level) as Level)
  }
}

function words(core: string, stretch = ''): TopicWord[] {
  const toWords = (list: string, isCore: boolean) =>
    list
      .split(/\s+/)
      .filter(Boolean)
      .map((text) => ({ text, hsk: levels.get(text) ?? null, core: isCore }))
  return [...toWords(core, true), ...toWords(stretch, false)]
}

// Edges are written once and mirrored, so neighbours are symmetric by construction.
const edges: [string, string][] = [
  ['food', 'shopping'],
  ['food', 'family'],
  ['food', 'weekend'],
  ['classes', 'time'],
  ['classes', 'work'],
  ['classes', 'hobbies'],
  ['family', 'work'],
  ['family', 'weekend'],
  ['shopping', 'around'],
  ['shopping', 'weather'],
  ['hobbies', 'weekend'],
  ['hobbies', 'time'],
  ['weekend', 'around'],
  ['weekend', 'time'],
  ['weekend', 'weather'],
  ['weather', 'around'],
  ['weather', 'time'],
  ['around', 'work'],
  ['time', 'work'],
]

function neighboursOf(id: string): string[] {
  return edges.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []))
}

type TopicDef = Omit<Topic, 'neighbours' | 'words'> & { core: string; stretch?: string }

const defs: TopicDef[] = [
  {
    id: 'food',
    label: 'Ordering food',
    scene: 'You are 小林 (Xiǎo Lín), a friendly waiter in a small Chinese restaurant. The learner is ordering food and drink.',
    opening: 'Start by greeting them and asking what they would like to eat.',
    core: '要 吃 喝 什么 米饭 茶 水 好吃 钱 几 个 碗 杯 谢谢 请 菜 饭 想 面条 饺子 包子 可乐 咖啡 牛奶 鸡蛋 啤酒 肉 鱼 饭店 点',
    stretch: '饿 渴 辣 甜 菜单 服务员 筷子 汤 果汁 蛋糕 面包 饮料',
  },
  {
    id: 'classes',
    label: 'Classes',
    scene: 'You are 王明 (Wáng Míng), a friendly classmate chatting with the learner after a lesson. You talk about classes, teachers, homework and the school day.',
    opening: 'Start by saying hello and asking what class they just had.',
    core: '老师 学生 学校 同学 学习 书 写 说 听 汉语 中文 英文 今天 明天 喜欢 星期 课 点 几 上课 下课 作业 考试 难 容易 问 教室 字 懂 问题 知道 读',
    stretch: '复习 练习 句子 词典 汉字 努力 认真 年级 成绩 准备',
  },
  {
    id: 'family',
    label: 'Family',
    scene: 'You are 李华 (Lǐ Huá), a friendly new acquaintance getting to know the learner. You chat about family: who is in it, where they live and what they do.',
    opening: 'Start by saying hello and asking how many people are in their family.',
    core: '家 爸爸 妈妈 哥哥 姐姐 弟弟 妹妹 儿子 女儿 朋友 名字 叫 岁 住 工作 人 口 大 小 狗 猫 喜欢 爷爷 奶奶 孩子 家人 一起 医生',
    stretch: '丈夫 妻子 父母 叔叔 阿姨 兄弟 姐妹 结婚 年轻 老人 照片',
  },
  {
    id: 'shopping',
    label: 'Shopping',
    scene: 'You are 张阿姨 (Zhāng āyí), a friendly stallholder at a market selling fruit and everyday things. The learner is buying something.',
    opening: 'Start by greeting them and asking what they would like to buy.',
    core: '买 卖 块 贵 苹果 东西 钱 个 要 给 谢谢 大 小 多 少 衣服 商店 水果 太 便宜 香蕉 斤 还 别的 西瓜 件 鞋 新 白 红 黑',
    stretch: '一共 超市 市场 打折 试 颜色 现金 付 重 新鲜',
  },
  {
    id: 'hobbies',
    label: 'Hobbies',
    scene: 'You are 小陈 (Xiǎo Chén), a friendly new acquaintance. You chat about what you both like doing in your free time.',
    opening: 'Start by saying hello and asking what they like doing in their free time.',
    core: '喜欢 爱 看 书 电影 听 音乐 打 玩 做 电视 一起 爱好 唱歌 跑步 游泳 做饭 足球 篮球 跳舞 游戏 旅游 好玩 常常 有时候 运动 歌 电脑',
    stretch: '画画 兴趣 比赛 锻炼 爬山 钢琴 骑 自行车 参加',
  },
  {
    id: 'weekend',
    label: 'Weekend plans',
    scene: 'You are 小周 (Xiǎo Zhōu), a friendly friend making plans with the learner for the weekend.',
    opening: 'Start by saying hello and asking what they are doing this weekend.',
    core: '星期六 星期天 上午 下午 晚上 去 想 一起 吃饭 电影 朋友 看 玩 家 明天 今天 点 回 咖啡 周末 公园 休息 见面 先 一下 有空',
    stretch: '打算 然后 安排 计划 聚会 逛街 睡觉 旅行 可能 邀请',
  },
  {
    id: 'weather',
    label: 'Weather',
    scene: 'You are 小刘 (Xiǎo Liú), a friendly neighbour making small talk about the weather and the seasons.',
    opening: 'Start by saying hello and asking what the weather is like today.',
    core: '天气 今天 明天 冷 热 下雨 雨 天 太 喜欢 昨天 下雪 雪 晴天 阴天 刮风 风 有点儿 春天 夏天 秋天 冬天 季节 太阳 度 外面',
    stretch: '暖和 凉快 伞 云 温度 空气 比较 最 比 天气预报 变化',
  },
  {
    id: 'around',
    label: 'Getting around',
    scene: 'You are 赵师傅 (Zhào shīfu), a friendly taxi driver. The learner has just got in and you talk about where they are going and how to get there.',
    opening: 'Start by greeting them and asking where they want to go.',
    core: '去 来 哪儿 这儿 那儿 前面 后面 车 走 开 坐 到 路 快 远 近 左边 右边 地铁 公交车 出租车 分钟 小时 停 机场 火车站 旁边 请问 慢',
    stretch: '路口 红绿灯 一直 马路 地图 司机 堵车 附近 迷路 地址',
  },
  {
    id: 'time',
    label: 'Time and dates',
    scene: 'You are 小梅 (Xiǎo Méi), a friendly new acquaintance. You chat about days, dates and times, and settle a time to meet.',
    opening: 'Start by saying hello and asking what day it is today.',
    core: '现在 几 点 分钟 半 今天 明天 昨天 星期 月 号 年 早上 上午 中午 下午 晚上 时候 什么时候 天 生日 时间 小时 周 每天 以前 以后 早 晚 刻 已经',
    stretch: '日期 春节 马上 准时 迟到 提前 终于 经常',
  },
  {
    id: 'work',
    label: 'Work and jobs',
    scene: 'You are 小马 (Xiǎo Mǎ), a friendly new acquaintance at a get-together. You chat about work: what the learner does, where they work and how their day goes.',
    opening: 'Start by saying hello and asking what work they do.',
    core: '工作 公司 医生 老师 学生 做 忙 电脑 电话 喜欢 什么 哪儿 累 每天 医院 上班 下班 同事 老板 办公室 开会 经理 司机 服务员 工人 现在 钱 学校',
    stretch: '律师 警察 护士 会议 工资 面试 经验 加班 请假 辞职',
  },
]

const basicsCore = `我 你 他 她 它 我们 你们 他们 这 那 谁 什么 哪 怎么 几 多少 为什么 是 的 了 吗 呢 不 没 没有 有 很 也 都 和 在 好 对 吧 啊 个
一 二 三 四 五 六 七 八 九 十 零 两 请 谢谢 对不起 没关系 再见 你好 想 要 会 可以 能 太 里 因为 所以 就 但是 还 一点儿`

export const topics: Topic[] = [
  ...defs.map(({ core, stretch, ...topic }) => ({
    ...topic,
    neighbours: neighboursOf(topic.id),
    words: words(core, stretch),
  })),
  {
    id: BASICS_TOPIC_ID,
    label: 'Basics',
    scene: 'You are a friendly Mandarin tutor chatting with a beginner.',
    opening: 'Start by greeting them.',
    neighbours: [],
    hidden: true,
    words: words(basicsCore),
  },
]
