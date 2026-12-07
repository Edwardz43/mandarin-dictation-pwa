/**
 * 輕量級繁體中文注音自動拆解字典與破音字校正引擎
 * - 涵蓋國小低～中年級高頻生字與常見破音字
 * - 支援詞彙級情境消歧（WORD_READING_OVERRIDES）與 ttsOverride 替代字建議
 */

export const ZHUYIN_TONES = Object.freeze(['', 'ˊ', 'ˇ', 'ˋ', '˙']);

const BOPOMOFO_CHAR_REGEX = /^[\u3105-\u3129]$/;

/**
 * 破音字清單：首項為最常見預設讀音；ttsChar 僅於系統朗讀易誤讀之讀音時提供替代同音字
 */
export const POLYPHONE_CHAR_MAP = {
  行: [
    { reading: 'ㄒㄧㄥˊ', note: '行走、進行' },
    { reading: 'ㄏㄤˊ', ttsChar: '航', note: '銀行、行業、行列' }
  ],
  樂: [
    { reading: 'ㄌㄜˋ', note: '快樂、樂趣' },
    { reading: 'ㄩㄝˋ', ttsChar: '月', note: '音樂、樂器、國樂' }
  ],
  仔: [
    { reading: 'ㄗˇ', ttsChar: '紫', note: '仔細' },
    { reading: 'ㄗㄞˇ', ttsChar: '宰', note: '牛仔、仔豬' }
  ],
  長: [
    { reading: 'ㄔㄤˊ', note: '長短、長久、長江' },
    { reading: 'ㄓㄤˇ', ttsChar: '掌', note: '長大、校長、成長' }
  ],
  重: [
    { reading: 'ㄓㄨㄥˋ', note: '重要、沉重、重量' },
    { reading: 'ㄔㄨㄥˊ', ttsChar: '蟲', note: '重新、重複、重寫' }
  ],
  覺: [
    { reading: 'ㄐㄩㄝˊ', note: '覺得、感覺、聽覺' },
    { reading: 'ㄐㄧㄠˋ', ttsChar: '叫', note: '睡覺、午覺' }
  ],
  校: [
    { reading: 'ㄒㄧㄠˋ', note: '學校、校長、校園' },
    { reading: 'ㄐㄧㄠˋ', ttsChar: '叫', note: '校對、校正' }
  ],
  假: [
    { reading: 'ㄐㄧㄚˇ', note: '假裝、真假、假如' },
    { reading: 'ㄐㄧㄚˋ', ttsChar: '架', note: '放假、暑假、請假' }
  ],
  漂: [
    { reading: 'ㄆㄧㄠˋ', note: '漂亮' },
    { reading: 'ㄆㄧㄠ', ttsChar: '飄', note: '漂流、漂浮' },
    { reading: 'ㄆㄧㄠˇ', note: '漂白' }
  ],
  便: [
    { reading: 'ㄅㄧㄢˋ', note: '方便、便利、便當' },
    { reading: 'ㄆㄧㄢˊ', note: '便宜' }
  ],
  難: [
    { reading: 'ㄋㄢˊ', note: '困難、難過、難題' },
    { reading: 'ㄋㄢˋ', note: '災難、逃難' }
  ],
  散: [
    { reading: 'ㄙㄢˋ', note: '散步、解散、分散' },
    { reading: 'ㄙㄢˇ', ttsChar: '傘', note: '散文、鬆散' }
  ],
  好: [
    { reading: 'ㄏㄠˇ', note: '美好、好好、好人' },
    { reading: 'ㄏㄠˋ', ttsChar: '浩', note: '好奇、愛好、好學' }
  ],
  和: [
    { reading: 'ㄏㄜˊ', note: '和平、暖和、溫和' },
    { reading: 'ㄏㄢˋ', ttsChar: '漢', note: '我和你（口語）' },
    { reading: 'ㄏㄨㄛˊ', ttsChar: '活', note: '和麵' },
    { reading: 'ㄏㄨㄛˋ', ttsChar: '貨', note: '和稀泥' }
  ],
  發: [
    { reading: 'ㄈㄚ', note: '發現、出發、發芽' },
    { reading: 'ㄈㄚˋ', ttsChar: '法', note: '頭髮、理髮' }
  ],
  還: [
    { reading: 'ㄏㄞˊ', note: '還有、還是、還沒' },
    { reading: 'ㄏㄨㄢˊ', ttsChar: '環', note: '歸還、還書、還給' }
  ],
  教: [
    { reading: 'ㄐㄧㄠˋ', note: '教室、教師、教育' },
    { reading: 'ㄐㄧㄠ', ttsChar: '交', note: '教書、教導' }
  ],
  數: [
    { reading: 'ㄕㄨˋ', note: '數學、數字、分數' },
    { reading: 'ㄕㄨˇ', ttsChar: '鼠', note: '數一數、數數' }
  ],
  轉: [
    { reading: 'ㄓㄨㄢˇ', note: '轉彎、轉身、好轉' },
    { reading: 'ㄓㄨㄢˋ', ttsChar: '賺', note: '旋轉、轉動、公轉' }
  ],
  傳: [
    { reading: 'ㄔㄨㄢˊ', note: '傳遞、傳說、傳統' },
    { reading: 'ㄓㄨㄢˋ', ttsChar: '賺', note: '傳記、自傳' }
  ],
  背: [
    { reading: 'ㄅㄟˋ', note: '背後、背書、背影' },
    { reading: 'ㄅㄟ', ttsChar: '杯', note: '背書包、背著' }
  ],
  空: [
    { reading: 'ㄎㄨㄥ', note: '天空、空氣、空間' },
    { reading: 'ㄎㄨㄥˋ', ttsChar: '控', note: '空白、空地、有空' }
  ],
  分: [
    { reading: 'ㄈㄣ', note: '分數、分開、分鐘' },
    { reading: 'ㄈㄣˋ', ttsChar: '份', note: '成分、養分、本分' }
  ],
  種: [
    { reading: 'ㄓㄨㄥˇ', note: '種子、種類、各種' },
    { reading: 'ㄓㄨㄥˋ', ttsChar: '眾', note: '種樹、種花、種田' }
  ],
  乾: [
    { reading: 'ㄍㄢ', note: '乾淨、餅乾、乾燥' },
    { reading: 'ㄑㄧㄢˊ', ttsChar: '前', note: '乾坤' }
  ],
  少: [
    { reading: 'ㄕㄠˇ', note: '多少、減少、缺少' },
    { reading: 'ㄕㄠˋ', ttsChar: '哨', note: '少年、少女' }
  ],
  中: [
    { reading: 'ㄓㄨㄥ', note: '中間、中午、中國' },
    { reading: 'ㄓㄨㄥˋ', ttsChar: '眾', note: '猜中、中獎、命中' }
  ],
  正: [
    { reading: 'ㄓㄥˋ', note: '正確、正方形、正在' },
    { reading: 'ㄓㄥ', ttsChar: '爭', note: '正月' }
  ],
  間: [
    { reading: 'ㄐㄧㄢ', note: '時間、房間、中間' },
    { reading: 'ㄐㄧㄢˋ', ttsChar: '見', note: '間隔、間接' }
  ],
  更: [
    { reading: 'ㄍㄥˋ', note: '更加、更好、更多' },
    { reading: 'ㄍㄥ', ttsChar: '耕', note: '更換、更新、三更' }
  ],
  沒: [
    { reading: 'ㄇㄟˊ', note: '沒有、沒關係' },
    { reading: 'ㄇㄛˋ', ttsChar: '末', note: '淹沒、沉沒、出沒' }
  ],
  倒: [
    { reading: 'ㄉㄠˇ', note: '跌倒、倒下、打倒' },
    { reading: 'ㄉㄠˋ', ttsChar: '到', note: '倒水、倒退、反倒' }
  ],
  落: [
    { reading: 'ㄌㄨㄛˋ', note: '落葉、降落、角落' },
    { reading: 'ㄌㄠˋ', ttsChar: '烙', note: '落枕' }
  ],
  相: [
    { reading: 'ㄒㄧㄤ', note: '相信、互相、相同' },
    { reading: 'ㄒㄧㄤˋ', ttsChar: '象', note: '照相、相片、長相' }
  ],
  量: [
    { reading: 'ㄌㄧㄤˊ', note: '測量、量一量' },
    { reading: 'ㄌㄧㄤˋ', ttsChar: '亮', note: '力量、數量、重量' }
  ],
  結: [
    { reading: 'ㄐㄧㄝˊ', note: '結束、結果、團結' },
    { reading: 'ㄐㄧㄝ', ttsChar: '皆', note: '結實、結果實' }
  ],
  應: [
    { reading: 'ㄧㄥ', note: '應該、應當' },
    { reading: 'ㄧㄥˋ', ttsChar: '映', note: '答應、反應、照應' }
  ],
  差: [
    { reading: 'ㄔㄚˋ', note: '差不多、差一點' },
    { reading: 'ㄔㄚ', ttsChar: '叉', note: '差別、差距' },
    { reading: 'ㄔㄞ', ttsChar: '拆', note: '出差、郵差' }
  ],
  盛: [
    { reading: 'ㄕㄥˋ', note: '盛開、茂盛' },
    { reading: 'ㄔㄥˊ', ttsChar: '城', note: '盛飯、盛湯' }
  ],
  省: [
    { reading: 'ㄕㄥˇ', note: '節省、省力、省錢' },
    { reading: 'ㄒㄧㄥˇ', ttsChar: '醒', note: '反省' }
  ],
  興: [
    { reading: 'ㄒㄧㄥˋ', note: '高興、興趣' },
    { reading: 'ㄒㄧㄥ', ttsChar: '星', note: '興奮、興旺、振興' }
  ],
  調: [
    { reading: 'ㄊㄧㄠˊ', note: '調整、協調、調皮' },
    { reading: 'ㄉㄧㄠˋ', ttsChar: '掉', note: '調查、聲調、強調' }
  ],
  降: [
    { reading: 'ㄐㄧㄤˋ', note: '降落、下降、降低' },
    { reading: 'ㄒㄧㄤˊ', ttsChar: '祥', note: '投降' }
  ],
  露: [
    { reading: 'ㄌㄨˋ', note: '露水、露天、露營' },
    { reading: 'ㄌㄡˋ', ttsChar: '漏', note: '露臉、露面' }
  ],
  似: [
    { reading: 'ㄙˋ', note: '似乎、相似' },
    { reading: 'ㄕˋ', ttsChar: '是', note: '似的' }
  ],
  得: [
    { reading: 'ㄉㄜˊ', note: '得到、獲得、得意' },
    { reading: 'ㄉㄜ˙', ttsChar: '的', note: '跑得快、寫得好' },
    { reading: 'ㄉㄟˇ', note: '總得、得要' }
  ],
  為: [
    { reading: 'ㄨㄟˋ', note: '因為、為了、為什麼' },
    { reading: 'ㄨㄟˊ', ttsChar: '圍', note: '行為、成為、以為' }
  ],
  當: [
    { reading: 'ㄉㄤ', note: '當然、當作、相當' },
    { reading: 'ㄉㄤˋ', ttsChar: '蕩', note: '適當、上當、便當' }
  ],
  都: [
    { reading: 'ㄉㄡ', note: '都是、全部都' },
    { reading: 'ㄉㄨ', ttsChar: '督', note: '都市、首都' }
  ],
  只: [
    { reading: 'ㄓˇ', note: '只要、只有、只是' },
    { reading: 'ㄓ', ttsChar: '隻', note: '單只' }
  ],
  看: [
    { reading: 'ㄎㄢˋ', note: '看見、看書、觀看' },
    { reading: 'ㄎㄢ', ttsChar: '刊', note: '看守、看門、看護' }
  ],
  著: [
    { reading: 'ㄓㄜ˙', note: '看著、走著、拿著' },
    { reading: 'ㄓㄠˊ', ttsChar: '朝', note: '著急、睡著' },
    { reading: 'ㄓㄨㄛˊ', ttsChar: '卓', note: '穿著、著想' }
  ],
  巴: [
    { reading: 'ㄅㄚ', note: '巴士、泥巴、嘴巴' },
    { reading: '˙ㄅㄚ', note: '尾巴（輕聲）' }
  ],
  子: [
    { reading: 'ㄗˇ', note: '子女、種子、君子' },
    { reading: '˙ㄗ', note: '桌子、椅子、孩子（輕聲）' }
  ],
  頭: [
    { reading: 'ㄊㄡˊ', note: '頭髮、開頭、頭腦' },
    { reading: '˙ㄊㄡ', note: '石頭、木頭、拳頭（輕聲）' }
  ],
  嗎: [
    { reading: '˙ㄇㄚ', note: '好嗎、對嗎（語氣詞）' },
    { reading: 'ㄇㄚˇ', ttsChar: '馬', note: '嗎啡' }
  ],
  呢: [
    { reading: '˙ㄋㄜ', note: '你呢、在哪裡呢' },
    { reading: 'ㄋㄧˊ', ttsChar: '尼', note: '呢喃' }
  ],
  呀: [
    { reading: '˙ㄧㄚ', note: '好呀、對呀' },
    { reading: 'ㄧㄚ', note: '哎呀' }
  ],
  吧: [
    { reading: '˙ㄅㄚ', note: '好吧、走吧' },
    { reading: 'ㄅㄚ', note: '網吧' }
  ]
};

/**
 * 常見國小國語生詞情境消歧表（優先套用正確破音字與輕聲讀法）
 */
export const WORD_READING_OVERRIDES = {
  銀行: ['ㄧㄣˊ', 'ㄏㄤˊ'],
  行業: ['ㄏㄤˊ', 'ㄧㄝˋ'],
  人行道: ['ㄖㄣˊ', 'ㄒㄧㄥˊ', 'ㄉㄠˋ'],
  仔細: ['ㄗˇ', 'ㄒㄧˋ'],
  尾巴: ['ㄨㄟˇ', '˙ㄅㄚ'],
  快樂: ['ㄎㄨㄞˋ', 'ㄌㄜˋ'],
  音樂: ['ㄧㄣ', 'ㄩㄝˋ'],
  樂器: ['ㄩㄝˋ', 'ㄑㄧˋ'],
  長大: ['ㄓㄤˇ', 'ㄉㄚˋ'],
  校長: ['ㄒㄧㄠˋ', 'ㄓㄤˇ'],
  學校: ['ㄒㄧㄠˋ', 'ㄒㄧㄠˋ'],
  長度: ['ㄔㄤˊ', 'ㄉㄨˋ'],
  重新: ['ㄔㄨㄥˊ', 'ㄒㄧㄣ'],
  重複: ['ㄔㄨㄥˊ', 'ㄈㄨˋ'],
  重要: ['ㄓㄨㄥˋ', 'ㄧㄠˋ'],
  睡覺: ['ㄕㄨㄟˋ', 'ㄐㄧㄠˋ'],
  覺得: ['ㄐㄩㄝˊ', '˙ㄉㄜ'],
  感覺: ['ㄍㄢˇ', 'ㄐㄩㄝˊ'],
  方便: ['ㄈㄤ', 'ㄅㄧㄢˋ'],
  便宜: ['ㄆㄧㄢˊ', 'ㄧˊ'],
  漂亮: ['ㄆㄧㄠˋ', 'ㄌㄧㄤˋ'],
  放假: ['ㄈㄤˋ', 'ㄐㄧㄚˋ'],
  暑假: ['ㄕㄨˇ', 'ㄐㄧㄚˋ'],
  假裝: ['ㄐㄧㄚˇ', 'ㄓㄨㄤ'],
  困難: ['ㄎㄨㄣˋ', 'ㄋㄢˊ'],
  難過: ['ㄋㄢˊ', 'ㄍㄨㄛˋ'],
  散步: ['ㄙㄢˋ', 'ㄅㄨˋ'],
  好奇: ['ㄏㄠˋ', 'ㄑㄧˊ'],
  美好: ['ㄇㄟˇ', 'ㄏㄠˇ'],
  頭髮: ['ㄊㄡˊ', 'ㄈㄚˇ'],
  出發: ['ㄔㄨ', 'ㄈㄚ'],
  歸還: ['ㄍㄨㄟ', 'ㄏㄨㄢˊ'],
  還有: ['ㄏㄞˊ', 'ㄧㄡˇ'],
  教室: ['ㄐㄧㄠˋ', 'ㄕˋ'],
  數學: ['ㄕㄨˋ', 'ㄒㄩㄝˊ'],
  數數: ['ㄕㄨˇ', 'ㄕㄨˋ'],
  旋轉: ['ㄒㄩㄢˊ', 'ㄓㄨㄢˋ'],
  轉彎: ['ㄓㄨㄢˇ', 'ㄨㄢ'],
  書包: ['ㄕㄨ', 'ㄅㄠ'],
  背後: ['ㄅㄟˋ', 'ㄏㄡˋ'],
  天空: ['ㄊㄧㄢ', 'ㄎㄨㄥ'],
  空白: ['ㄎㄨㄥˋ', 'ㄅㄞˊ'],
  種子: ['ㄓㄨㄥˇ', '˙ㄗ'],
  種樹: ['ㄓㄨㄥˋ', 'ㄕㄨˋ'],
  乾淨: ['ㄍㄢ', 'ㄐㄧㄥˋ'],
  高興: ['ㄍㄠ', 'ㄒㄧㄥˋ'],
  興奮: ['ㄒㄧㄥ', 'ㄈㄣˋ'],
  朋友: ['ㄆㄥˊ', '˙ㄧㄡ'],
  東西: ['ㄉㄨㄥ', 'ㄒㄧ'],
  太陽: ['ㄊㄞˋ', 'ㄧㄤˊ'],
  眼睛: ['ㄧㄢˇ', 'ㄐㄧㄥ'],
  石頭: ['ㄕˊ', '˙ㄊㄡ'],
  木頭: ['ㄇㄨˋ', '˙ㄊㄡ'],
  桌子: ['ㄓㄨㄛ', '˙ㄗ'],
  椅子: ['ㄧˇ', '˙ㄗ'],
  孩子: ['ㄏㄞˊ', '˙ㄗ'],
  爸爸: ['ㄅㄚˋ', '˙ㄅㄚ'],
  媽媽: ['ㄇㄚ', '˙ㄇㄚ'],
  哥哥: ['ㄍㄜ', '˙ㄍㄜ'],
  姐姐: ['ㄐㄧㄝˇ', '˙ㄐㄧㄝ'],
  弟弟: ['ㄉㄧˋ', '˙ㄉㄧ'],
  妹妹: ['ㄇㄟˋ', '˙ㄇㄟ'],
  我們: ['ㄨㄛˇ', '˙ㄇㄣ'],
  他們: ['ㄊㄚ', '˙ㄇㄣ']
};

/**
 * 常用國字單音對照表（國小一至四年級高頻字庫）
 * 格式：'漢字:注音' 以空白分隔，啟動時解析為 Map
 */
const COMMON_CHAR_DATA = `
一:ㄧ 二:ㄦˋ 三:ㄙㄢ 四:ㄙˋ 五:ㄨˇ 六:ㄌㄧㄡˋ 七:ㄑㄧ 八:ㄅㄚ 九:ㄐㄧㄡˇ 十:ㄕˊ
百:ㄅㄞˇ 千:ㄑㄧㄢ 萬:ㄨㄢˋ 零:ㄌㄧㄥˊ 兩:ㄌㄧㄤˇ 第:ㄉㄧˋ 次:ㄘˋ 個:ㄍㄜˋ 雙:ㄕㄨㄤ
人:ㄖㄣˊ 大:ㄉㄚˋ 小:ㄒㄧㄠˇ 男:ㄋㄢˊ 女:ㄋㄩˇ 老:ㄌㄠˇ 幼:ㄧㄡˋ 兒:ㄦˊ 童:ㄊㄨㄥˊ 孩:ㄏㄞˊ
爸:ㄅㄚˋ 媽:ㄇㄚ 爺:ㄧㄝˊ 奶:ㄋㄞˇ 哥:ㄍㄜ 姐:ㄐㄧㄝˇ 弟:ㄉㄧˋ 妹:ㄇㄟˋ 家:ㄐㄧㄚ 庭:ㄊㄧㄥˊ
父:ㄈㄨˋ 母:ㄇㄨˇ 兄:ㄒㄩㄥ 叔:ㄕㄨˊ 伯:ㄅㄛˊ 阿:ㄚ 姨:ㄧˊ 親:ㄑㄧㄣ 戚:ㄑㄧ 友:ㄧㄡˇ
我:ㄨㄛˇ 你:ㄋㄧˇ 您:ㄋㄧㄣˊ 他:ㄊㄚ 她:ㄊㄚ 它:ㄊㄚ 們:˙ㄇㄣ 自:ㄗˋ 己:ㄐㄧˇ 誰:ㄕㄟˊ
這:ㄓㄜˋ 那:ㄋㄚˋ 哪:ㄋㄚˇ 裡:ㄌㄧˇ 邊:ㄅㄧㄢ 上:ㄕㄤˋ 下:ㄒㄧㄚˋ 左:ㄗㄨㄛˇ 右:ㄧㄡˋ 前:ㄑㄧㄢˊ
後:ㄏㄡˋ 內:ㄋㄟˋ 外:ㄨㄞˋ 旁:ㄆㄤˊ 頂:ㄉㄧㄥˇ 底:ㄉㄧˇ 處:ㄔㄨˋ 位:ㄨㄟˋ 置:ㄓˋ 方:ㄈㄤ
東:ㄉㄨㄥ 西:ㄒㄧ 南:ㄋㄢˊ 北:ㄅㄟˇ
春:ㄔㄨㄣ 夏:ㄒㄧㄚˋ 秋:ㄑㄧㄡ 冬:ㄉㄨㄥ 年:ㄋㄧㄢˊ 月:ㄩㄝˋ 日:ㄖˋ 天:ㄊㄧㄢ 時:ㄕˊ 刻:ㄎㄜˋ
早:ㄗㄠˇ 晨:ㄔㄣˊ 午:ㄨˇ 晚:ㄨㄢˇ 夜:ㄧㄝˋ 今:ㄐㄧㄣ 昨:ㄗㄨㄛˊ 明:ㄇㄧㄥˊ 久:ㄐㄧㄡˇ 快:ㄎㄨㄞˋ
慢:ㄇㄢˋ 忙:ㄇㄤˊ 剛:ㄍㄤ 才:ㄘㄞˊ 總:ㄗㄨㄥˇ 常:ㄔㄤˊ 經:ㄐㄧㄥ 永:ㄩㄥˇ 遠:ㄩㄢˇ 近:ㄐㄧㄣˋ
晴:ㄑㄧㄥˊ 朗:ㄌㄤˇ 雲:ㄩㄣˊ 霧:ㄨˋ 雨:ㄩˇ 雪:ㄒㄩㄝˇ 風:ㄈㄥ 雷:ㄌㄟˊ 電:ㄉㄧㄢˋ 光:ㄍㄨㄤ
太:ㄊㄞˋ 陽:ㄧㄤˊ 星:ㄒㄧㄥ 亮:ㄌㄧㄤˋ 閃:ㄕㄢˇ 暖:ㄋㄨㄢˇ 溫:ㄨㄣ 熱:ㄖㄜˋ 冷:ㄌㄥˇ 涼:ㄌㄧㄤˊ
冰:ㄅㄧㄥ 寒:ㄏㄢˊ 氣:ㄑㄧˋ 候:ㄏㄡˋ 季:ㄐㄧˋ 節:ㄐㄧㄝˊ
山:ㄕㄢ 水:ㄕㄨㄟˇ 海:ㄏㄞˇ 河:ㄏㄜˊ 湖:ㄏㄨˊ 溪:ㄒㄧ 江:ㄐㄧㄤ 波:ㄅㄛ 浪:ㄌㄤˋ 沙:ㄕㄚ
石:ㄕˊ 土:ㄊㄨˇ 地:ㄉㄧˋ 球:ㄑㄧㄡˊ 林:ㄌㄧㄣˊ 森:ㄙㄣ 樹:ㄕㄨˋ 木:ㄇㄨˋ 枝:ㄓ 葉:ㄧㄝˋ
花:ㄏㄨㄚ 草:ㄘㄠˇ 苗:ㄇㄧㄠˊ 根:ㄍㄣ 芽:ㄧㄚˊ 果:ㄍㄨㄛˇ 實:ㄕˊ 瓜:ㄍㄨㄚ 米:ㄇㄧˇ 菜:ㄘㄞˋ
田:ㄊㄧㄢˊ 園:ㄩㄢˊ 農:ㄋㄨㄥˊ 村:ㄘㄨㄣ 郊:ㄐㄧㄠ 景:ㄐㄧㄥˇ 色:ㄙㄜˋ 美:ㄇㄟˇ 麗:ㄌㄧˋ 秀:ㄒㄧㄡˋ
動:ㄉㄨㄥˋ 物:ㄨˋ 鳥:ㄋㄧㄠˇ 魚:ㄩˊ 蟲:ㄔㄨㄥˊ 貓:ㄇㄠ 狗:ㄍㄡˇ 牛:ㄋㄧㄡˊ 羊:ㄧㄤˊ 馬:ㄇㄚˇ 豬:ㄓㄨ
雞:ㄐㄧ 鴨:ㄧㄚ 鵝:ㄜˊ 兔:ㄊㄨˋ 虎:ㄏㄨˇ 熊:ㄒㄩㄥˊ 象:ㄒㄧㄤˋ 猴:ㄏㄡˊ 鹿:ㄌㄨˋ 獅:ㄕ
蝴:ㄏㄨˊ 蝶:ㄉㄧㄝˊ 蜂:ㄈㄥ 蟻:ㄧˇ 蛙:ㄨㄚ 蛇:ㄕㄜˊ 龜:ㄍㄨㄟ 飛:ㄈㄟ 翅:ㄔˋ 膀:ㄅㄤˇ
尾:ㄨㄟˇ 毛:ㄇㄠˊ 羽:ㄩˇ 爪:ㄓㄨㄚˇ 巢:ㄔㄠˊ 鳴:ㄇㄧㄥˊ 叫:ㄐㄧㄠˋ 跳:ㄊㄧㄠˋ 跑:ㄆㄠˇ 游:ㄧㄡˊ
身:ㄕㄣ 體:ㄊㄧˇ 眼:ㄧㄢˇ 睛:ㄐㄧㄥ 耳:ㄦˇ 朵:ㄉㄨㄛˇ 鼻:ㄅㄧˊ 嘴:ㄗㄨㄟˇ 口:ㄎㄡˇ 牙:ㄧㄚˊ
舌:ㄕㄜˊ 臉:ㄌㄧㄢˇ 眉:ㄇㄟˊ 手:ㄕㄡˇ 指:ㄓˇ 掌:ㄓㄤˇ 腳:ㄐㄧㄠˇ 腿:ㄊㄨㄟˇ 膝:ㄒㄧ 心:ㄒㄧㄣ
腦:ㄋㄠˇ 腹:ㄈㄨˋ 肚:ㄉㄨˋ 肩:ㄐㄧㄢ 汗:ㄏㄢˋ 淚:ㄌㄟˋ 血:ㄒㄩㄝˇ 骨:ㄍㄨˇ 皮:ㄆㄧˊ 膚:ㄈㄨ
紅:ㄏㄨㄥˊ 橙:ㄔㄥˊ 黃:ㄏㄨㄤˊ 綠:ㄌㄩˋ 藍:ㄌㄢˊ 紫:ㄗˇ 白:ㄅㄞˊ 黑:ㄏㄟ 灰:ㄏㄨㄟ 粉:ㄈㄣˇ
金:ㄐㄧㄣ 銀:ㄧㄣˊ 彩:ㄘㄞˇ 鮮:ㄒㄧㄢ 豔:ㄧㄢˋ 暗:ㄢˋ 淡:ㄉㄢˋ 濃:ㄋㄨㄥˊ 深:ㄕㄣ 淺:ㄑㄧㄢˇ
學:ㄒㄩㄝˊ 習:ㄒㄧˊ 課:ㄎㄜˋ 本:ㄅㄣˇ 文:ㄨㄣˊ 字:ㄗˋ 詞:ㄘˊ 語:ㄩˇ 句:ㄐㄩˋ 段:ㄉㄨㄢˋ
篇:ㄆㄧㄢ 章:ㄓㄤ 讀:ㄉㄨˊ 書:ㄕㄨ 寫:ㄒㄧㄝˇ 作:ㄗㄨㄛˋ 畫:ㄏㄨㄚˋ 圖:ㄊㄨˊ 紙:ㄓˇ 筆:ㄅㄧˇ
墨:ㄇㄛˋ 硯:ㄧㄢˋ 尺:ㄔˇ 橡:ㄒㄧㄤˋ 擦:ㄘㄚ 簿:ㄅㄨˋ 練:ㄌㄧㄢˋ 考:ㄎㄠˇ 試:ㄕˋ 題:ㄊㄧˊ
答:ㄉㄚˊ 案:ㄢˋ 錯:ㄘㄨㄛˋ 對:ㄉㄨㄟˋ 改:ㄍㄞˇ 查:ㄔㄚˊ 問:ㄨㄣˋ 講:ㄐㄧㄤˇ 說:ㄕㄨㄛ 話:ㄏㄨㄚˋ
聽:ㄊㄧㄥ 念:ㄋㄧㄢˋ 朗:ㄌㄤˇ 誦:ㄙㄨㄥˋ 記:ㄐㄧˋ 憶:ㄧˋ 思:ㄙ 想:ㄒㄧㄤˇ 認:ㄖㄣˋ 識:ㄕˋ
知:ㄓ 道:ㄉㄠˋ 懂:ㄉㄨㄥˇ 明:ㄇㄧㄥˊ 白:ㄅㄞˊ 聰:ㄘㄨㄥ 慧:ㄏㄨㄟˋ 勇:ㄩㄥˇ 敢:ㄍㄢˇ 努:ㄋㄨˇ
力:ㄌㄧˋ 用:ㄩㄥˋ 細:ㄒㄧˋ 認:ㄖㄣˋ 真:ㄓㄣ 努:ㄋㄨˇ 專:ㄓㄨㄢ 注:ㄓㄨˋ 勤:ㄑㄧㄣˊ 勞:ㄌㄠˊ
師:ㄕ 同:ㄊㄨㄥˊ 班:ㄅㄢ 級:ㄐㄧˊ 室:ㄕˋ 桌:ㄓㄨㄛ 椅:ㄧˇ 門:ㄇㄣˊ 窗:ㄔㄨㄤ 牆:ㄑㄧㄤˊ
黑:ㄏㄟ 板:ㄅㄢˇ 操:ㄘㄠ 場:ㄔㄤˇ 館:ㄍㄨㄢˇ 升:ㄕㄥ 旗:ㄑㄧˊ 禮:ㄌㄧˇ 堂:ㄊㄤˊ 鐘:ㄓㄨㄥ
醫:ㄧ 院:ㄩㄢˋ 診:ㄓㄣˇ 所:ㄙㄨㄛˇ 警:ㄐㄧㄥˇ 察:ㄔㄚˊ 局:ㄐㄩˊ 郵:ㄧㄡˊ 店:ㄉㄧㄢˋ 商:ㄕㄤ
市:ㄕˋ 街:ㄐㄧㄝ 路:ㄌㄨˋ 巷:ㄒㄧㄤˋ 橋:ㄑㄧㄠˊ 村:ㄘㄨㄣ 鄉:ㄒㄧㄤ 城:ㄔㄥˊ 鎮:ㄓㄣˋ 國:ㄍㄨㄛˊ
車:ㄔㄜ 船:ㄔㄨㄢˊ 機:ㄐㄧ 鐵:ㄊㄧㄝˇ 站:ㄓㄢˋ 票:ㄆㄧㄠˋ 旅:ㄌㄩˇ 遊:ㄧㄡˊ 客:ㄎㄜˋ 廳:ㄊㄧㄥ
房:ㄈㄤˊ 屋:ㄨ 樓:ㄌㄡˊ 梯:ㄊㄧ 院:ㄩㄢˋ 廚:ㄔㄨˊ 衛:ㄨㄟˋ 浴:ㄩˋ 床:ㄔㄨㄤˊ 被:ㄅㄟˋ
枕:ㄓㄣˇ 燈:ㄉㄥ 鏡:ㄐㄧㄥˋ 鐘:ㄓㄨㄥ 錶:ㄅㄧㄠˇ 鎖:ㄙㄨㄛˇ 鑰:ㄧㄠˋ 匙:˙ㄕ 傘:ㄙㄢˇ 袋:ㄉㄞˋ
衣:ㄧ 服:ㄈㄨˊ 褲:ㄎㄨˋ 裙:ㄑㄩㄣˊ 鞋:ㄒㄧㄝˊ 襪:ㄨㄚˋ 帽:ㄇㄠˋ 巾:ㄐㄧㄣ 扣:ㄎㄡˋ 鈕:ㄋㄧㄡˇ
吃:ㄔ 喝:ㄏㄜ 飯:ㄈㄢˋ 麵:ㄇㄧㄢˋ 湯:ㄊㄤ 粥:ㄓㄡ 餅:ㄅㄧㄥˇ 糖:ㄊㄤˊ 鹽:ㄧㄢˊ 油:ㄧㄡˊ
茶:ㄔㄚˊ 奶:ㄋㄞˇ 蛋:ㄉㄢˋ 肉:ㄖㄡˋ 豆:ㄉㄡˋ 腐:ㄈㄨˇ 甜:ㄊㄧㄢˊ 酸:ㄙㄨㄢ 苦:ㄎㄨˇ 辣:ㄌㄚˋ
鹹:ㄒㄧㄢˊ 香:ㄒㄧㄤ 味:ㄨㄟˋ 餓:ㄜˋ 飽:ㄅㄠˇ 渴:ㄎㄜˇ 煮:ㄓㄨˇ 炒:ㄔㄠˇ 洗:ㄒㄧˇ 切:ㄑㄧㄝ
做:ㄗㄨㄛˋ 去:ㄑㄩˋ 來:ㄌㄞˊ 回:ㄏㄨㄟˊ 到:ㄉㄠˋ 走:ㄗㄡˇ 步:ㄅㄨˋ 站:ㄓㄢˋ 坐:ㄗㄨㄛˋ 躺:ㄊㄤˇ
睡:ㄕㄨㄟˋ 醒:ㄒㄧㄥˇ 起:ㄑㄧˇ 穿:ㄔㄨㄢ 脫:ㄊㄨㄛ 拿:ㄋㄚˊ 放:ㄈㄤˋ 提:ㄊㄧˊ 抱:ㄅㄠˋ 推:ㄊㄨㄟ
拉:ㄌㄚ 開:ㄎㄞ 關:ㄍㄨㄢ 進:ㄐㄧㄣˋ 出:ㄔㄨ 入:ㄖㄨˋ 過:ㄍㄨㄛˋ 找:ㄓㄠˇ 尋:ㄒㄩㄣˊ 買:ㄇㄞˇ
賣:ㄇㄞˋ 送:ㄙㄨㄥˋ 給:ㄍㄟˇ 收:ㄕㄡ 借:ㄐㄧㄝˋ 存:ㄘㄨㄣˊ 幫:ㄅㄤ 助:ㄓㄨˋ 謝:ㄒㄧㄝˋ 請:ㄑㄧㄥˇ
讓:ㄖㄤˋ 陪:ㄆㄟˊ 伴:ㄅㄢˋ 等:ㄉㄥˇ 待:ㄉㄞˋ 望:ㄨㄤˋ 瞧:ㄑㄧㄠˊ 見:ㄐㄧㄢˋ 碰:ㄆㄥˋ 遇:ㄩˋ
愛:ㄞˋ 喜:ㄒㄧˇ 歡:ㄏㄨㄢ 笑:ㄒㄧㄠˋ 哭:ㄎㄨ 怕:ㄆㄚˋ 驚:ㄐㄧㄥ 奇:ㄑㄧˊ 怪:ㄍㄨㄞˋ 感:ㄍㄢˇ
謝:ㄒㄧㄝˋ 抱:ㄅㄠˋ 歉:ㄑㄧㄢˋ 擔:ㄉㄢ 憂:ㄧㄡ 愁:ㄔㄡˊ 煩:ㄈㄢˊ 惱:ㄋㄠˇ 氣:ㄑㄧˋ 怒:ㄋㄨˋ
溫:ㄨㄣ 柔:ㄖㄡˊ 慈:ㄘˊ 祥:ㄒㄧㄤˊ 誠:ㄔㄥˊ 實:ㄕˊ 謙:ㄑㄧㄢ 虛:ㄒㄩ 禮:ㄌㄧˇ 貌:ㄇㄠˋ
守:ㄕㄡˇ 規:ㄍㄨㄟ 矩:ㄐㄩˇ 整:ㄓㄥˇ 齊:ㄑㄧˊ 潔:ㄐㄧㄝˊ 淨:ㄐㄧㄥˋ 髒:ㄗㄤ 亂:ㄌㄨㄢˋ 壞:ㄏㄨㄞˋ
破:ㄆㄛˋ 舊:ㄐㄧㄡˋ 新:ㄒㄧㄣ 鮮:ㄒㄧㄢ 豐:ㄈㄥ 富:ㄈㄨˋ 窮:ㄑㄩㄥˊ 貴:ㄍㄨㄟˋ 賤:ㄐㄧㄢˋ 輕:ㄑㄧㄥ
高:ㄍㄠ 矮:ㄞˇ 胖:ㄆㄤˋ 瘦:ㄕㄡˋ 短:ㄉㄨㄢˇ 寬:ㄎㄨㄢ 窄:ㄓㄞˇ 粗:ㄘㄨ 細:ㄒㄧˋ 厚:ㄏㄡˋ
薄:ㄅㄠˊ 圓:ㄩㄢˊ 方:ㄈㄤ 扁:ㄅㄧㄢˇ 尖:ㄐㄧㄢ 彎:ㄨㄢ 直:ㄓˊ 平:ㄆㄧㄥˊ 斜:ㄒㄧㄝˊ 陡:ㄉㄡˇ
急:ㄐㄧˊ 緩:ㄏㄨㄢˇ 靜:ㄐㄧㄥˋ 吵:ㄔㄠˇ 鬧:ㄋㄠˋ 安:ㄢ 全:ㄑㄩㄢˊ 危:ㄨㄟˊ 險:ㄒㄧㄢˇ 救:ㄐㄧㄡˋ
護:ㄏㄨˋ 保:ㄅㄠˇ 衛:ㄨㄟˋ 建:ㄐㄧㄢˋ 造:ㄗㄠˋ 設:ㄕㄜˋ 計:ㄐㄧˋ 創:ㄔㄨㄤˋ 編:ㄅㄧㄢ 織:ㄓ
演:ㄧㄢˇ 唱:ㄔㄤˋ 歌:ㄍㄜ 舞:ㄨˇ 彈:ㄊㄢˊ 奏:ㄗㄡˋ 鼓:ㄍㄨˇ 掌:ㄓㄤˇ 拍:ㄆㄞ 球:ㄑㄧㄡˊ
玩:ㄨㄢˊ 遊:ㄧㄡˊ 戲:ㄒㄧˋ 猜:ㄘㄞ 謎:ㄇㄧˊ 故:ㄍㄨˋ 事:ㄕˋ 夢:ㄇㄥˋ 希:ㄒㄧ 願:ㄩㄢˋ
成:ㄔㄥˊ 功:ㄍㄨㄥ 敗:ㄅㄞˋ 勝:ㄕㄥˋ 利:ㄌㄧˋ 輸:ㄕㄨ 贏:ㄧㄥˊ 賽:ㄙㄞˋ 獎:ㄐㄧㄤˇ 勵:ㄌㄧˋ
是:ㄕˋ 的:˙ㄉㄜ 了:˙ㄌㄜ 在:ㄗㄞˋ 有:ㄧㄡˇ 無:ㄨˊ 不:ㄅㄨˋ 也:ㄧㄝˇ 就:ㄐㄧㄡˋ 才:ㄘㄞˊ
很:ㄏㄣˇ 最:ㄗㄨㄟˋ 非:ㄈㄟ 挺:ㄊㄧㄥˇ 越:ㄩㄝˋ 漸:ㄐㄧㄢˋ 忽:ㄏㄨ 然:ㄖㄢˊ 突:ㄊㄨˊ 趕:ㄍㄢˇ
忙:ㄇㄤˊ 卻:ㄑㄩㄝˋ 雖:ㄙㄨㄟ 但:ㄉㄢˋ 因:ㄧㄣ 所:ㄙㄨㄛˇ 如:ㄖㄨˊ 果:ㄍㄨㄛˇ 若:ㄖㄨㄛˋ
而:ㄦˊ 且:ㄑㄧㄝˇ 或:ㄏㄨㄛˋ 與:ㄩˇ 及:ㄐㄧˊ 從:ㄘㄨㄥˊ 向:ㄒㄧㄤˋ 往:ㄨㄤˇ 離:ㄌㄧˊ 靠:ㄎㄠˋ
依:ㄧ 靠:ㄎㄠˋ 順:ㄕㄨㄣˋ 利:ㄌㄧˋ 仔:ㄗˇ 細:ㄒㄧˋ 迷:ㄇㄧˊ 路:ㄌㄨˋ 慌:ㄏㄨㄤ 張:ㄓㄤ
幸:ㄒㄧㄥˋ 福:ㄈㄨˊ 舒:ㄕㄨ 適:ㄕˋ 健:ㄐㄧㄢˋ 康:ㄎㄤ 活:ㄏㄨㄛˊ 潑:ㄆㄛ 聰:ㄘㄨㄥ 敏:ㄇㄧㄣˇ
漂:ㄆㄧㄠˋ 乖:ㄍㄨㄞ 巧:ㄑㄧㄠˇ 笨:ㄅㄣˋ 懶:ㄌㄢˇ 惰:ㄉㄨㄛˋ 驕:ㄐㄧㄠ 傲:ㄠˋ 害:ㄏㄞˋ 羞:ㄒㄧㄡ
羨:ㄒㄧㄢˋ 慕:ㄇㄨˋ 嫉:ㄐㄧˊ 妒:ㄉㄨˋ 感:ㄍㄢˇ 動:ㄉㄨㄥˋ 欣:ㄒㄧㄣ 賞:ㄕㄤˇ 讚:ㄗㄢˋ 嘆:ㄊㄢˋ
原:ㄩㄢˊ 諒:ㄌㄧㄤˋ 改:ㄍㄞˇ 變:ㄅㄧㄢˋ 決:ㄐㄩㄝˊ 定:ㄉㄧㄥˋ 選:ㄒㄩㄢˇ 擇:ㄗㄜˊ 準:ㄓㄨㄣˇ 備:ㄅㄟˋ
計:ㄐㄧˋ 劃:ㄏㄨㄚˋ 練:ㄌㄧㄢˋ 習:ㄒㄧˊ 複:ㄈㄨˋ 預:ㄩˋ 討:ㄊㄠˇ 論:ㄌㄨㄣˋ 商:ㄕㄤ 量:ㄌㄧㄤˊ
報:ㄅㄠˋ 告:ㄍㄠˋ 通:ㄊㄨㄥ 知:ㄓ 聯:ㄌㄧㄢˊ 絡:ㄌㄨㄛˋ 約:ㄩㄝ 定:ㄉㄧㄥˋ 守:ㄕㄡˇ 信:ㄒㄧㄣˋ
誠:ㄔㄥˊ 懇:ㄎㄣˇ 勇:ㄩㄥˇ 氣:ㄑㄧˋ 堅:ㄐㄧㄢ 強:ㄑㄧㄤˊ 耐:ㄋㄞˋ 毅:ㄧˋ 恆:ㄏㄥˊ 志:ㄓˋ
氣:ㄑㄧˋ 節:ㄐㄧㄝˊ 操:ㄘㄠ 培:ㄆㄟˊ 養:ㄧㄤˇ 灌:ㄍㄨㄢˋ 溉:ㄍㄞˋ 播:ㄅㄛ 芽:ㄧㄚˊ 綻:ㄓㄢˋ
採:ㄘㄞˇ 摘:ㄓㄞ 收:ㄕㄡ 穫:ㄏㄨㄛˋ 藏:ㄘㄤˊ 儲:ㄔㄨˇ 存:ㄘㄨㄣˊ 運:ㄩㄣˋ 搬:ㄅㄢ 抬:ㄊㄞˊ
扛:ㄎㄤˊ 拖:ㄊㄨㄛ 拉:ㄌㄚ 推:ㄊㄨㄟ 搖:ㄧㄠˊ 晃:ㄏㄨㄤˋ 震:ㄓㄣˋ 顫:ㄔㄢˋ 抖:ㄉㄡˇ 掉:ㄉㄧㄠˋ
飛:ㄈㄟ 舞:ㄨˇ 翩:ㄆㄧㄢ 飄:ㄆㄧㄠ 浮:ㄈㄨˊ 沉:ㄔㄣˊ 游:ㄧㄡˊ 泳:ㄩㄥˇ 潛:ㄑㄧㄢˊ 爬:ㄆㄚˊ
鑽:ㄗㄨㄢ 躲:ㄉㄨㄛˇ 藏:ㄘㄤˊ 追:ㄓㄨㄟ 趕:ㄍㄢˇ 捕:ㄅㄨˇ 捉:ㄓㄨㄛ 逃:ㄊㄠˊ 跑:ㄆㄠˇ 溜:ㄌㄧㄡ
測:ㄘㄜˋ 驗:ㄧㄢˋ 評:ㄆㄧㄥˊ 估:ㄍㄨ 檢:ㄐㄧㄢˇ 訂:ㄉㄧㄥˋ 核:ㄏㄜˊ 標:ㄅㄧㄠ 範:ㄈㄢˋ 例:ㄌㄧˋ
單:ㄉㄢ 元:ㄩㄢˊ 坊:ㄈㄤ 拼:ㄆㄧㄣ 音:ㄧㄣ 格:ㄍㄜˊ 框:ㄎㄨㄤ 幕:ㄇㄨˋ 網:ㄨㄤˇ 頁:ㄧㄝˋ
訊:ㄒㄩㄣˋ 息:ㄒㄧˊ 資:ㄗ 料:ㄌㄧㄠˋ 庫:ㄎㄨˋ 檔:ㄉㄤˇ 端:ㄉㄨㄢ 帳:ㄓㄤˋ 號:ㄏㄠˋ 密:ㄇㄧˋ
碼:ㄇㄚˇ 管:ㄍㄨㄢˇ 理:ㄌㄧˇ 統:ㄊㄨㄥˇ 表:ㄅㄧㄠˇ 像:ㄒㄧㄤˋ 照:ㄓㄠˋ 片:ㄆㄧㄢˋ 影:ㄧㄥˇ 視:ㄕˋ
聲:ㄕㄥ 響:ㄒㄧㄤˇ 暫:ㄗㄢˋ 停:ㄊㄧㄥˊ 繼:ㄐㄧˋ 續:ㄒㄩˋ 完:ㄨㄢˊ 失:ㄕ 誤:ㄨˋ 補:ㄅㄨˇ
充:ㄔㄨㄥ 增:ㄗㄥ 加:ㄐㄧㄚ 刪:ㄕㄢ 除:ㄔㄨˊ 修:ㄒㄧㄡ 取:ㄑㄩˇ 清:ㄑㄧㄥ 掃:ㄙㄠˇ 折:ㄓㄜˊ
疊:ㄉㄧㄝˊ 剪:ㄐㄧㄢˇ 貼:ㄊㄧㄝ 黏:ㄋㄧㄢˊ 綁:ㄅㄤˇ 解:ㄐㄧㄝˇ 繫:ㄐㄧˋ 箱:ㄒㄧㄤ 扇:ㄕㄢˋ 器:ㄑㄧˋ
具:ㄐㄩˋ 材:ㄘㄞˊ 質:ㄓˊ 玻:ㄅㄛ 璃:ㄌㄧˊ
`;

function buildCommonCharMap() {
  const map = new Map();
  const tokens = COMMON_CHAR_DATA.trim().split(/\s+/);
  for (const token of tokens) {
    const colonIdx = token.indexOf(':');
    if (colonIdx <= 0) continue;
    const ch = token.slice(0, colonIdx);
    const reading = token.slice(colonIdx + 1);
    if (!ch || !reading) continue;
    if (!map.has(ch)) {
      map.set(ch, reading);
    }
  }
  return map;
}

const COMMON_CHAR_MAP = buildCommonCharMap();

/**
 * 將注音字串（例如 "ㄑㄧㄥˊ"、"˙ㄅㄚ"、"ㄅㄚ˙"）解析為 { zhuyin: string[], tone: string }
 * @param {string} raw
 * @returns {{ zhuyin: string[], tone: string }}
 */
export function parseZhuyinString(raw) {
  if (typeof raw !== 'string') {
    return { zhuyin: [], tone: '' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { zhuyin: [], tone: '' };
  }

  let tone = '';
  const zhuyin = [];

  for (const ch of trimmed) {
    if (ch === 'ˊ' || ch === 'ˇ' || ch === 'ˋ' || ch === '˙') {
      tone = ch;
    } else if (ch === 'ˉ') {
      tone = '';
    } else if (BOPOMOFO_CHAR_REGEX.test(ch)) {
      zhuyin.push(ch);
    }
  }

  return { zhuyin, tone };
}

/**
 * 將 { zhuyin, tone } 轉回可閱讀的注音字串（輕聲置前，二三四聲置後）
 * @param {string[]} zhuyinArray
 * @param {string} tone
 * @returns {string}
 */
export function formatZhuyinString(zhuyinArray, tone = '') {
  const syms = Array.isArray(zhuyinArray) ? zhuyinArray.filter(Boolean).join('') : '';
  const cleanTone = typeof tone === 'string' ? tone.trim() : '';
  if (!syms) return '';
  if (cleanTone === '˙') return `˙${syms}`;
  if (cleanTone === 'ˊ' || cleanTone === 'ˇ' || cleanTone === 'ˋ') {
    return `${syms}${cleanTone}`;
  }
  return syms;
}

/**
 * 查詢單一國字的所有支援讀音（若為破音字則回傳多筆選項）
 * @param {string} char
 * @returns {Array<{ reading: string, zhuyin: string[], tone: string, ttsChar?: string, note?: string }>}
 */
export function lookupCharReadings(char) {
  if (typeof char !== 'string' || !char.trim()) return [];
  const ch = char.trim()[0];

  if (POLYPHONE_CHAR_MAP[ch]) {
    return POLYPHONE_CHAR_MAP[ch].map((entry) => {
      const parsed = parseZhuyinString(entry.reading);
      return {
        reading: formatZhuyinString(parsed.zhuyin, parsed.tone),
        zhuyin: parsed.zhuyin,
        tone: parsed.tone,
        ttsChar: entry.ttsChar || undefined,
        note: entry.note || ''
      };
    });
  }

  const single = COMMON_CHAR_MAP.get(ch);
  if (single) {
    const parsed = parseZhuyinString(single);
    return [
      {
        reading: formatZhuyinString(parsed.zhuyin, parsed.tone),
        zhuyin: parsed.zhuyin,
        tone: parsed.tone
      }
    ];
  }

  return [];
}

/**
 * 依目前選取之各字讀音產生 ttsOverride 字串
 * @param {Array<{ char: string, selectedReading?: string, ttsChar?: string, readings?: Array }>} chars
 * @returns {string}
 */
export function buildTtsOverride(chars) {
  if (!Array.isArray(chars) || chars.length === 0) return '';
  return chars
    .map((item) => {
      if (!item || !item.char) return '';
      if (item.ttsChar) return item.ttsChar;
      const readingStr =
        item.selectedReading || formatZhuyinString(item.zhuyin, item.tone);
      const matched = Array.isArray(item.readings)
        ? item.readings.find((r) => r.reading === readingStr)
        : null;
      return matched?.ttsChar || item.char;
    })
    .join('');
}

/**
 * 自動拆解整個生詞的注音、聲調、破音字選項與 ttsOverride
 * @param {string} word
 */
export function decomposeWord(word) {
  const cleanWord = typeof word === 'string' ? word.trim() : '';
  if (!cleanWord) {
    return { word: '', ttsOverride: '', chars: [] };
  }

  const wordOverride = WORD_READING_OVERRIDES[cleanWord] || null;
  const charArray = Array.from(cleanWord);

  const chars = charArray.map((ch, idx) => {
    const readings = lookupCharReadings(ch);
    const overrideStr = wordOverride?.[idx];

    let chosen = null;
    if (overrideStr) {
      const parsedOverride = parseZhuyinString(overrideStr);
      const normalizedOverride = formatZhuyinString(
        parsedOverride.zhuyin,
        parsedOverride.tone
      );
      chosen =
        readings.find((r) => r.reading === normalizedOverride) || {
          reading: normalizedOverride,
          zhuyin: parsedOverride.zhuyin,
          tone: parsedOverride.tone
        };
    } else if (readings.length > 0) {
      chosen = readings[0];
    }

    if (!chosen) {
      return {
        char: ch,
        zhuyin: [],
        tone: '',
        selectedReading: '',
        ttsChar: undefined,
        readings: [],
        isPolyphone: false,
        isUnknown: true
      };
    }

    return {
      char: ch,
      zhuyin: [...chosen.zhuyin],
      tone: chosen.tone,
      selectedReading: chosen.reading,
      ttsChar: chosen.ttsChar,
      readings,
      isPolyphone: readings.length > 1,
      isUnknown: false
    };
  });

  const ttsOverride = buildTtsOverride(chars);

  return {
    word: cleanWord,
    ttsOverride,
    chars
  };
}
