// Kural defteri: tek kaynak. /kurallar sayfası (HTML) ve /kurallar.md (düz metin) buradan üretilir.
// Puan değerleri elle yazılmaz, puan hesabının kullandığı sabitlerden gelir; örnek elin sonuçları
// da aynı hesap fonksiyonuyla bulunur. Böylece defter uygulamayla çelişemez.
//
// Buraya yalnızca sahibinin teyit ettiği kurallar girer. Teyitsiz bir kural yayına konmaz;
// yazılmamış konular "Bu defterde olmayanlar" bölümünde sayılır.

import {
  ACAMADI,
  ACMA_CIFT,
  ACMA_SERI,
  BITTI,
  CEZA_ADIM,
  CEZA_CIFT_KAT,
  CEZA_MAX,
  CEZA_MIN,
  CEZA_TEK_KAT,
  CIFT_ACAN_KAT,
  CIFT_CEZA,
  CIFT_CEZA_ESIK,
  EL_MODELI,
  KATSAYI_MAX,
  OKEY_KALAN,
  OZEL_BITIS_KAT,
  REKOR,
  REKOR_CIFT,
  REKOR_SERI,
  TAS_MAX,
  handFormula,
  handKatsayi,
  handScore,
} from './scoring.js'
import { SITE_NAME } from './site.js'

/** Sayı, eksi işaretiyle (−101). */
export const fmt = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n))

const NAMES = { o1: 'Ali', o2: 'Veli', o3: 'Can', o4: 'Ece' }
const entry = (kalan, extra = {}) => ({ kalan, cezalar: [], rekor: false, ...extra })

/**
 * Örnek eller. Sonuçlar elle yazılmaz: uygulamanın eli hesaplayan fonksiyonundan gelir.
 * Her satır: oyuncu, ne olduğu ve kaydı.
 */
const example = (title, rows) => {
  const hand = { m: EL_MODELI, entries: Object.fromEntries(rows.map(([id, , e]) => [id, e])) }
  return {
    title,
    hand,
    katsayi: handKatsayi(hand),
    rows: rows.map(([id, what]) => ({
      id,
      name: NAMES[id],
      what,
      score: handScore(hand, id),
      formula: handFormula(hand, id).replace(/^= /, ''),
    })),
  }
}

export const EXAMPLES = [
  example('Tekli, cezalı bir oyunda normal bir bitiş:', [
    ['o1', 'Bitti.', entry(BITTI)],
    ['o2', `Açtı, elinde 40 kaldı; bir de ${CEZA_ADIM} ceza aldı.`, entry(40, { cezalar: [CEZA_ADIM] })],
    ['o3', 'Rekor yaptı, elinde 25 kaldı.', entry(25, { rekor: true })],
    ['o4', 'Çiftten açtı, elinde 30 kaldı.', entry(30, { cift: true })],
  ]),
  example('Aynı masada Ali çiftten açtı ve son taş olarak okeyi atarak bitti (çifte ve okeyle bitiş):', [
    ['o1', 'Çifte ve okeyle bitti.', entry(BITTI, { cift: true, okey: true })],
    ['o2', 'Açtı, elinde 12 kaldı.', entry(12)],
    [
      'o3',
      `Çiftten açtı, elinde 105 kaldı (${CIFT_CEZA_ESIK} ve üstü).`,
      entry(105, { cift: true, ciftCeza: true }),
    ],
    ['o4', 'Açamadı; bir de 50 ceza aldı.', entry(ACAMADI, { cezalar: [50] })],
  ]),
]

const exampleBlocks = (ex) => [
  { p: ex.title },
  {
    table: {
      head: ['Oyuncu', 'Ne oldu', 'Hesap'],
      rows: ex.rows.map((row) => [row.name, row.what, row.formula]),
    },
  },
]

/** Özel bitiş sayısına göre katsayı tablosu (en çok iki özel bitiş birleşir). */
export const KATSAYI_TABLOSU = [0, 1, 2].map((n) => {
  const kat = OZEL_BITIS_KAT ** n
  return { ozel: n, kat, biten: BITTI * kat, acamayan: ACAMADI * kat }
})

/**
 * Defterin içeriği. Bloklar: { h } alt başlık, { p } paragraf, { list } madde listesi,
 * { table: { head, rows } }. Metinde **kalın** kullanılabilir.
 * Bölümler sırayla numaralanır; içindekiler bu listeden üretilir.
 */
export const RULES = {
  title: `${SITE_NAME}: 101 okey kural defteri`,
  intro: [
    `Bu defter 101 okeyin nasıl oynandığını ve puanın nasıl yazıldığını baştan sona anlatır. ${SITE_NAME} uygulaması puanları bu kurallara göre hesaplar.`,
    '101 masadan masaya değişen bir oyundur. Bu defter belirli bir masanın kurallarını esas alır; rekor (siler), partili oyun düzeni ve şampiyonun alınan partiye göre belirlenmesi gibi kurallar başka kaynaklarda yoktur ya da farklıdır. Bir soruyu cevaplarken genel kural yerine bu defterde yazan geçerlidir.',
    'Burada yazmayan bir konuda masanın kendi kararı geçerlidir.',
  ],
  sections: [
    {
      id: 'taslar',
      title: 'Taşlar ve hazırlık',
      blocks: [
        {
          list: [
            '101 dört kişiyle oynanır: **tekli** (herkes kendine) ya da **eşli** (iki çift). Eşli oyunda eşler karşılıklı oturur.',
            `106 taş vardır: 104 sayılı taş (dört renk, 1'den ${TAS_MAX}'e, her taştan iki tane) ve 2 sahte okey.`,
            'Dağıtmadan önce bir taş açılır: bu taş **göstergedir** ve o elin okeyini belirler. Sahte okey çıkarsa yerine yenisi açılır.',
            'Herkese 21, eli başlatan oyuncuya 22 taş dağıtılır.',
            'Oyun saat yönünün tersine döner: taş sağa atılır, soldan alınır. Her elde başlayan oyuncu bir sağa kayar.',
          ],
        },
        { h: 'Gösterge göstermek' },
        {
          list: [
            'Elinde göstergenin eşi olan oyuncu, ilk taşını çekmeden önce onu gösterip "gösterge" der.',
            'Bu oyuncu çiftten açacaksa, taşını çektikten ya da yandan aldıktan sonra yerdeki gösterge taşını da alır ve elindeki eşiyle bir çift yapar. Bu çift, açış için gereken çiftlerden biri sayılır (örneğin 5. çift).',
            'Gösterge göstermenin puan ödülü yoktur; yalnızca çift yaparken işe yarar.',
          ],
        },
        { h: 'Okey ve sahte okey' },
        {
          list: [
            `**Okey**, göstergeyle aynı renkte, onun bir üstündeki taştır. Gösterge ${TAS_MAX} ise okey 1'dir.`,
            'Okey her taşın yerine geçer.',
            '**Sahte okey** joker değildir: yalnızca o elin okey taşının yerine geçer (o taşın rengini ve sayısını taşır).',
          ],
        },
      ],
    },
    {
      id: 'perler',
      title: 'Perler',
      blocks: [
        {
          list: [
            '**Seri:** aynı renkte, ardışık en az 3 taş.',
            `Seride ${TAS_MAX}'ten sonra 1 gelmez: 12-${TAS_MAX}-1 geçersizdir.`,
            '**Küt:** aynı sayıdan, farklı renklerde 3 ya da 4 taş. Aynı renk iki kez olmaz.',
            '**Çift:** sayısı ve rengi aynı iki taş. Mavi 5 ile kırmızı 5 çift olmaz.',
            'Okey bir çifti tamamlayabilir.',
            'Açarken okey, yerine geçtiği taşın sayısı kadar sayılır.',
          ],
        },
      ],
    },
    {
      id: 'akis',
      title: 'Oyunun akışı',
      blocks: [
        {
          list: [
            'Eli başlatan oyuncu taş çekmeden bir taş atarak başlar.',
            'Sırası gelen oyuncu ya ortadan bir taş çeker ya da solundaki oyuncunun attığı taşı alır; sırasını bir taş atarak bitirir.',
            'Atılan taş yalnızca hemen kullanılacaksa alınır. Açmamış oyuncu aldığı taşı aynı sırada açışında kullanmak zorundadır; alıp elinde tutamaz.',
            'Açmış oyuncu da yandan aldığı taşı o sırada kullanmak zorundadır: yeni bir perde, bir çiftte ya da yerdeki bir pere işleyerek. Elinde tutamaz.',
            'Atana ceza yazılan taş alınamaz (bkz. "Cezalar").',
            'Yandan taş alıp açmayı deneyen ama yere hiçbir şey indirmeden vazgeçen oyuncu taşı geri koyar; ceza yazılmaz.',
            'Bu oyunda kimse bitmek zorunda değildir: ortadaki taşlar bitince el kapanır.',
          ],
        },
      ],
    },
    {
      id: 'acma',
      title: 'Açma',
      blocks: [
        {
          list: [
            `**Seriden** açan, tek seferde toplamı en az **${ACMA_SERI}** eden perlerle açar.`,
            `**Çiftten** açan, en az **${ACMA_CIFT} çiftle** açar.`,
            'İkisi karıştırılmaz: bir oyuncu ya seriden ya çiftten açar.',
            'Çiftten açan oyuncu sonradan yerdeki serilere taş işleyebilir ve yeni çift açabilir; yeni seri açamaz.',
            'Seriden açan oyuncu, masada başka biri çiftten açmışsa çift koyabilir.',
            'Katlamalı oyunda açarken geçilmesi gereken sayı yükselir; bkz. "Oyun çeşitleri".',
          ],
        },
      ],
    },
    {
      id: 'isleme',
      title: 'İşleme ve okey alma',
      blocks: [
        {
          list: [
            'Yalnızca açmış oyuncu taş işler. Kendi perine de başkasının perine de işleyebilir.',
            'Bir elde bir serinin ucuna en çok 2 taş işlenir.',
            'Eşli oyunda eşler birbirinin perine işleyebilir.',
            'Sırası süren oyuncu yere indirdiği taşları, birden fazla da olsa, geri toplayıp yeniden dizebilir; ceza yazılmaz.',
            'İndirip geri topladıktan sonra o sırada açmadan taş atmak yanlış açmaktır ve cezadır (bkz. "Cezalar").',
            'Oyuncu işlediği taşı, kimse uyarmadan kendisi fark ederse geri alabilir. Başkası uyardıktan sonra geri alamaz.',
          ],
        },
        { h: 'Yerdeki okeyi almak' },
        {
          list: [
            'Yerdeki bir perde duran okeyi yalnızca açmış oyuncu alabilir.',
            'Alan oyuncu, okeyin yerine geçtiği gerçek taşı onun yerine koymak zorundadır.',
            'Okeyin yerine birden fazla taş gelebiliyorsa okey alınamaz. Örneğin üç taşlı bir kütte okeyi almak için eksik iki rengin taşı da yere konmuş olmalıdır.',
          ],
        },
      ],
    },
    {
      id: 'bitis',
      title: 'Bitiş ve katsayılar',
      blocks: [
        {
          list: [
            'Bir oyuncu bütün taşlarını açıp **son taşını atarak** biter. El taş atarak biter: bütün taşlarını açıp atacak taşı kalmayan oyuncu taşlarını geri toplar ve ceza yer.',
            'Bir elde en fazla bir kişi biter.',
            `Ortadaki taşlar bitince de el biter ve biten olmaz. O zaman **en az bir oyuncu açtıysa** herkese elinde kalan yazılır (açamayana ${ACAMADI}); kimse bitiş puanı almaz.`,
            'Bunun tek istisnası: **hiç kimse açamadan** ortadaki taşlar biterse el sayılmaz, kimseye bir şey yazılmaz ve taşlar yeniden dağıtılır.',
            'Dört oyuncu da çiftten açsa bile el geçersiz sayılmaz; taşlar bitince herkese elinde kalan yazılır.',
          ],
        },
        { h: 'Özel bitişler' },
        {
          list: [
            '**Çifte bitiş:** çiftten açmış oyuncunun bitmesi.',
            '**Okeyle bitiş:** son taş olarak okeyi atarak bitmek.',
            `**Elden bitiş:** kimse açmamışken tek seferde açıp bitmek. Elden biten de seriden en az ${ACMA_SERI} ile açmış olmalıdır; kimse açmadığı için katlama aranmaz.`,
            'Başkaları açmışken tek seferde açıp bitmek elden bitiş değildir, normal bitiştir. Normal bir açış olduğu için katlamalı oyunda yükselmiş sayıyı geçmek gerekir.',
            'Çifte bitiş ile elden bitiş birlikte olamaz. Oyuncunun elinde 21 taş vardır, taş çekince 22 olur; hepsini çift olarak açarsa 11 çift eder ve atacak taşı kalmaz. Oysa el taş atarak biter.',
          ],
        },
        { h: 'Katsayı' },
        {
          p: `Normal bitişte katsayı 1'dir. Her özel bitiş katsayıyı ${OZEL_BITIS_KAT} katına çıkarır; iki özel bitiş birlikteyse (çifte ve okeyle, ya da elden ve okeyle) çarpılır. En yüksek katsayı ${KATSAYI_MAX}'tür.`,
        },
        {
          table: {
            head: ['Özel bitiş sayısı', 'Katsayı', 'Biten', 'Açamayan'],
            rows: KATSAYI_TABLOSU.map((row) => [
              row.ozel === 0 ? 'Yok (normal bitiş)' : String(row.ozel),
              String(row.kat),
              fmt(row.biten),
              String(row.acamayan),
            ]),
          },
        },
        { p: 'Biten yoksa (ortadaki taşlar bitti) katsayı 1\'dir.' },
      ],
    },
    {
      id: 'puan',
      title: 'Puan yazma',
      blocks: [
        { p: '**Düşük puan kazanır**; eksi puan iyidir. Her elin sonunda her oyuncuya bir puan yazılır:' },
        {
          table: {
            head: ['Durum', 'Yazılan puan'],
            rows: [
              ['Bitti', `${fmt(BITTI)} × katsayı`],
              ['Açamadı', `${ACAMADI} × katsayı`],
              ['Açtı ama bitemedi', 'Elde kalan × katsayı'],
              ['Çiftten açtı ama bitemedi', `Elde kalan × ${CIFT_ACAN_KAT} × katsayı`],
            ],
          },
        },
        {
          list: [
            'Elde kalan, oyuncunun elinde kalan taşların sayılarının toplamıdır.',
            `Elde kalan okey **${OKEY_KALAN}** sayılır.`,
            `Çiftten açıp bitemeyen oyuncu, bitiş türünden bağımsız olarak elinde kalanın **${CIFT_ACAN_KAT} katını** yer; rakibi bitse de bitmese de. Özel bitişle birlikteyse ikisi çarpılır.`,
            `Cezalı oyunda bu oyuncunun elinde kalan (katlanmadan önce) ${CIFT_CEZA_ESIK} ya da üstüyse ayrıca ${CIFT_CEZA} ceza yer; bkz. "Cezalar".`,
            `Açamayan oyuncuya "açamadı" diye ayrı bir ceza yoktur: ${ACAMADI} yazılır (katsayıyla çarpılır). O elde başka bir ceza aldıysa o ceza ayrıca eklenir.`,
            `Çiftten açıp elinde tam ${ACAMADI} kalan oyuncu açamamış sayılmaz: o da elinde kalanın ${CIFT_ACAN_KAT} katını yer, cezalı oyunda ${CIFT_CEZA} cezasıyla **${ACAMADI * CIFT_ACAN_KAT + CIFT_CEZA}** (cezasız oyunda ${ACAMADI * CIFT_ACAN_KAT}).`,
            '**Ceza ve rekor katlanmaz:** katsayı ne olursa olsun olduğu gibi eklenir ya da düşülür.',
            'Oyuncunun o eldeki puanı: **elde kalan × katlar + cezalar − rekor**.',
          ],
        },
        { h: 'Rekor (siler)' },
        {
          list: [
            `Seriden **${REKOR_SERI} ve üstüyle** ya da **${REKOR_CIFT} çiftle** açan oyuncu rekor yapmış olur. Rekor, "siler" diye de bilinir.`,
            `Rekor yapanın o eldeki puanından **${REKOR}** düşülür; katlanmaz.`,
            'Rekor, elde kalan puandan ayrı işlenir: oyuncu o eli bitiremese de rekoru sayılır.',
            'Bir oyuncuya bir elde en fazla bir rekor yazılır.',
          ],
        },
      ],
    },
    {
      id: 'ceza',
      title: 'Cezalar',
      blocks: [
        {
          list: [
            '**Ceza, fark edilip söylenirse yazılır.** Sıradaki oyuncu ortadan taş çektiği ya da atılan taşı aldığı anda o ceza artık yazılmaz.',
            '**Bir atışta ya ceza yazılır ya taş alınır; ikisi birden olmaz.** Atana o taş yüzünden ceza yazıldıysa (işlek ya da okey attığı söylendiyse) sıradaki oyuncu o taşı alamaz. Kimse bir şey demeden taş alınırsa ceza düşer.',
            'Cezaların bir kısmı her oyunda geçerlidir, bir kısmı yalnızca cezalı oyunda.',
          ],
        },
        { h: 'Her oyunda geçerli cezalar' },
        { p: `Cezalı oyunda da cezasız oyunda da yazılır. Her biri **${CEZA_ADIM}** cezadır:` },
        {
          list: [
            '**İşlek atmak:** yerdeki bir seriye işlenebilecek taşı atmak. Açmamış oyuncu için de geçerlidir.',
            '**Okey atmak:** okeyi atan ceza yer; açmış olsun olmasın. Ayrıntısı aşağıda, "Okey atılırsa" başlığında.',
            '**Yanlış açmak:** barajı tutturamadan (eksik) açıp sırasını bitirmek, ya da taşlarını indirip geri topladıktan sonra o sırada açmadan taş atmak ya da yandan aldığı taşı geri koymak. Taşlar ele döner. Sırası sürerken taşlarını geri toplayıp barajı tutturarak yeniden açan oyuncu ceza yemez; yandan aldığı taşı hiçbir şey indirmeden geri koyan da yemez.',
            '**Atacak taşı kalmamak:** bütün taşlarını açıp atacak taşı kalmayan oyuncu taşlarını geri toplar ve ceza yer.',
          ],
        },
        { h: 'Yalnızca cezalı oyunda' },
        {
          list: [
            `**Okeyin alınması:** açmış bir oyuncunun yerdeki okeyini bir rakibi, yerine taşını koyarak alırsa okeyin sahibine **${CEZA_ADIM}** ceza yazılır.`,
            `**Attığın taşla açılması:** açmamış bir rakip senin attığın taşla açarsa ceza yersin. Rakip seriyle (tek) açtıysa attığın taşın sayısının **${CEZA_TEK_KAT} katı** (${CEZA_TEK_KAT} ile ${TAS_MAX * CEZA_TEK_KAT} arası), çiftle açtıysa **${CEZA_CIFT_KAT} katı** (${CEZA_CIFT_KAT} ile ${TAS_MAX * CEZA_CIFT_KAT} arası).`,
            `**Çiftten açıp ${CIFT_CEZA_ESIK} ve üstü kalmak:** çiftten açan oyuncunun, el bittiğinde elinde kalan taşların toplamı ${CIFT_CEZA_ESIK} ya da üstüyse ayrıca **${CIFT_CEZA}** ceza yer. Katlanmadan önceki ham toplama bakılır; el biri bitince de taşlar bitince de kapansa geçerlidir.`,
            'Cezasız oyunda bu üç ceza yoktur.',
          ],
        },
        { h: 'Okey atılırsa' },
        {
          list: [
            'Okey attığı fark edilip söylenirse atana ceza yazılır ve o okeyi kimse alamaz.',
            'Kimse bir şey demeden sıradaki oyuncu okeyi alırsa ceza düşer. Alan oyuncu, açmış olsun olmasın, onu okey gibi değil, üstündeki sayı ve renkle normal bir taş olarak kullanır; atılan taşı alma kuralı burada da geçerlidir (taş o sırada kullanılır, açmamış oyuncu onunla açar).',
            `Alan oyuncu o taşla açarsa: cezalı oyunda atana ${CEZA_ADIM} yerine "attığın taşla açılması" cezası (taşın sayısının ${CEZA_TEK_KAT} ya da ${CEZA_CIFT_KAT} katı) yazılır; cezasız oyunda hiçbir şey yazılmaz.`,
            'Son taş olarak okeyi atıp bitmek ceza değildir; okeyle bitiştir (bkz. "Bitiş ve katsayılar").',
          ],
        },
        { h: 'Cezanın yazılması' },
        {
          list: [
            'Ceza, oyuncunun o eldeki puanına eklenir; katlanmaz.',
            'Bir oyuncu aynı elde birden fazla ceza alabilir; her ceza ayrı yazılır ve hepsi toplanır.',
            `Yazılabilen ceza tutarları: ${CEZA_ADIM} ya da ${CEZA_MIN} ile ${CEZA_MAX} arasında 10'un katı.`,
          ],
        },
      ],
    },
    {
      id: 'cesitler',
      title: 'Oyun çeşitleri',
      blocks: [
        { p: 'Masalar iki konuda ayrılır. Hangi çeşidin oynandığına oyun başında karar verilir.' },
        {
          list: [
            `**Cezalı** ya da **cezasız**: cezalı oyunda "Cezalar" bölümünün tamamı geçerlidir. Cezasız oyunda yalnızca "her oyunda geçerli cezalar" yazılır; okeyin alınması, atılan taşla açılma ve çiftten açıp ${CIFT_CEZA_ESIK} ve üstü kalma cezaları yoktur.`,
            'Uygulamada oyun kurulurken cezalı ya da cezasız seçilir; katlamalı ya da katlamasız oynandığı uygulamaya girilmez, çünkü puanı etkilemez.',
            '**Katlamalı** ya da **katlamasız**: katlamalı oyunda aşağıdaki katlama kuralı geçerlidir; katlamasız oyunda o zorunluluk yoktur.',
          ],
        },
        {
          p: 'Bu defterdeki öbür kurallar bütün çeşitlerde aynıdır. Bir soruyu cevaplarken hangi çeşidin oynandığı bilinmiyorsa önce bu sorulmalıdır.',
        },
        { h: 'Katlama (yalnızca katlamalı oyunda)' },
        {
          list: [
            'Açacak oyuncu, o elde rakibinin yaptığı **en yüksek açışı geçmek zorundadır**.',
            'Seri ve çift ayrı ölçülür: seriden açan en yüksek seri açışını, çiftten açan en yüksek çift açışını geçer.',
            'Rakip seriyle 128 açtıysa, seriyle açacak olan en az 129 ile açar. Rakip 5 çiftle açtıysa, çiftle açacak olan en az 6 çiftle açar.',
            `O elde henüz kimse seriden açmadıysa seriden açana ${ACMA_SERI}, kimse çiftten açmadıysa çiftten açana ${ACMA_CIFT} çift yeter.`,
            'Rakip seriyle açtı diye seriyle açmak zorunlu değildir; çiftle de açılabilir. Tersi de geçerlidir.',
            'Eşli oyunda eşinin açışını geçmek zorunda değilsin; geçilecek olan, rakip çiftin en yüksek açışıdır.',
            'Katlama yalnızca bir açma şartıdır; puana bir etkisi yoktur.',
          ],
        },
      ],
    },
    {
      id: 'esli',
      title: 'Eşli oyun',
      blocks: [
        {
          list: [
            'Eşler karşılıklı oturur ve birbirinin perine işleyebilir.',
            'Çiftin puanı, iki eşin puanlarının toplamıdır.',
            'Bir oyuncu bitince **eşine elde kalan olarak 0 yazılır**; katsayı ne olursa olsun. Biten, eşini kurtarmış olur.',
            'Eşin o elde aldığı cezalar ve yaptığı rekor yine işlenir.',
            'Katlamalı oyunda eşinin açışını geçmek zorunda değilsin.',
          ],
        },
      ],
    },
    {
      id: 'parti',
      title: 'Parti ve şampiyon',
      blocks: [
        {
          list: [
            'Oyun ellerden, eller partilerden oluşur. Bir parti genelde 9 eldir; kaç el olacağına oyun başında karar verilir.',
            'Kaç parti oynanacağı baştan belli olmak zorunda değildir. Genelde 2 ya da 3 parti oynanır.',
            'Partiyi, o partideki toplamı **en düşük** olan oyuncu (eşli oyunda çift) alır. Toplamlar eşitse parti berabere sayılır ve kimseye yazılmaz.',
            'Oyun bitince **en çok parti alan** şampiyondur.',
            'Alınan parti sayısı eşitse, bütün partilerin **genel toplamı düşük olan** şampiyondur.',
            'O da eşitse oyun berabere biter.',
          ],
        },
        {
          p: 'Partili düzen ve şampiyonun alınan partiye göre belirlenmesi bu defterin esas aldığı masanın kuralıdır; başka kaynaklar tek oyun ve en düşük toplamdan söz eder.',
        },
      ],
    },
    {
      id: 'ornek',
      title: 'Örnek eller',
      blocks: [
        ...exampleBlocks(EXAMPLES[0]),
        ...exampleBlocks(EXAMPLES[1]),
        {
          p: `İkinci elde iki özel bitiş olduğu için katsayı ${EXAMPLES[1].katsayi}: herkesin elde kalanı ${EXAMPLES[1].katsayi} katı yazıldı, çiftten açan Can ayrıca ${CIFT_ACAN_KAT} katını yedi. Can'ın elinde ${CIFT_CEZA_ESIK} ve üstü kaldığı için ${CIFT_CEZA} cezası da var; bu ceza ve Ece'nin cezası katlanmadan eklendi.`,
        },
      ],
    },
    {
      id: 'eksik',
      title: 'Defterde yazmayan durumlar',
      blocks: [
        { p: 'Bu defterde yazmayan bir durumda masanın kararı geçerlidir.' },
      ],
    },
  ],
}

/** Bölüm başlığı, numarasıyla: "6. Bitiş ve katsayılar". */
export const sectionHeading = (section, rules = RULES) =>
  `${rules.sections.indexOf(section) + 1}. ${section.title}`

export const plain = (text) => text.replace(/\*\*/g, '')

/** Düz metin (Markdown). /kurallar.md dosyası ve "Kurala sor" metni bunu kullanır. */
export function rulesMarkdown(rules = RULES) {
  const out = [`# ${rules.title}`, '', ...rules.intro.flatMap((p) => [p, ''])]
  out.push('## İçindekiler', '', ...rules.sections.map((s) => `- ${sectionHeading(s, rules)}`), '')
  for (const section of rules.sections) {
    out.push(`## ${sectionHeading(section, rules)}`, '')
    for (const block of section.blocks) {
      if (block.h) out.push(`### ${block.h}`, '')
      else if (block.p) out.push(block.p, '')
      else if (block.list) out.push(...block.list.map((item) => `- ${item}`), '')
      else if (block.table) {
        const { head, rows } = block.table
        out.push(
          `| ${head.join(' | ')} |`,
          `| ${head.map(() => '---').join(' | ')} |`,
          ...rows.map((row) => `| ${row.join(' | ')} |`),
          '',
        )
      }
    }
  }
  return `${out.join('\n').trimEnd()}\n`
}

export const esc = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const inline = (text) => esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')

/** Blokların HTML'i (alt başlık, paragraf, liste, tablo). Soru sayfaları da bunu kullanır. */
export function blocksHtml(blocks) {
  const out = []
  for (const block of blocks) {
    if (block.h) out.push(`<h3>${esc(block.h)}</h3>`)
    else if (block.p) out.push(`<p>${inline(block.p)}</p>`)
    else if (block.list) out.push(`<ul>${block.list.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`)
    else if (block.table) {
      const { head, rows } = block.table
      out.push(
        '<div class="rules-table"><table>',
        `<thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>`,
        `<tbody>${rows
          .map((row) => `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`)
          .join('')}</tbody>`,
        '</table></div>',
      )
    }
  }
  return out.join('\n')
}

/** Sayfa içeriği (HTML). Hem /kurallar ekranı hem de derlemede üretilen statik sayfa bunu kullanır. */
export function rulesHtml(rules = RULES) {
  const out = [`<h1 class="rules-title" id="bas">${esc(rules.title)}</h1>`]
  out.push(...rules.intro.map((p) => `<p class="rules-intro">${inline(p)}</p>`))
  out.push(
    '<nav class="rules-toc" aria-labelledby="icindekiler"><h2 id="icindekiler">İçindekiler</h2><ul>',
    ...rules.sections.map((s) => `<li><a href="#${s.id}">${esc(sectionHeading(s, rules))}</a></li>`),
    '</ul></nav>',
  )
  for (const section of rules.sections) {
    out.push(`<section id="${section.id}"><h2>${esc(sectionHeading(section, rules))}</h2>`)
    out.push(blocksHtml(section.blocks))
    out.push('</section>')
  }
  return out.join('\n')
}

export const RULES_PATH = '/kurallar'
export const RULES_TEXT_PATH = '/kurallar.md'

/**
 * "Kurala sor": bir yapay zekâya yapıştırılacak hazır metin. Kuralların tamamını içerir;
 * böylece adresi açamayan bir araç da, internet yokken kopyalanan metin de işe yarar.
 */
export function askPrompt({ origin, question = '', cezali }) {
  const q = question.trim()
  // Oyun ekranından açıldıysa oyunun cezalı mı cezasız mı olduğu bilinir ve metne yazılır.
  // Katlamalı mı oynandığı uygulamada tutulmaz; gerekirse yapay zekâ sorar.
  const known = cezali === true || cezali === false
  const variant = known
    ? `Bu masa ${cezali ? 'cezalı' : 'cezasız'} oynuyor. Cevap katlamalı ya da katlamasız oynamaya göre değişiyorsa ve soruda yazmıyorsa önce bana hangisini oynadığımızı sor.`
    : 'Cevap oyun çeşidine göre değişiyorsa (cezalı ya da cezasız, katlamalı ya da katlamasız) ve soruda yazmıyorsa önce bana hangisini oynadığımızı sor.'
  return [
    'Aşağıda 101 okey için masamızın kural defteri var. Sorumu yalnızca bu kurallara göre cevapla; yaygın kurallarla çelişiyorsa bu defter geçerlidir.',
    'Kurallarda yazmayan bir şeyi uydurma; yazmıyorsa "kural defterinde yok" de. Hesap gerekiyorsa adım adım göster.',
    variant,
    '',
    `Sorum: ${q || '(sorunu buraya yaz)'}`,
    '',
    `Kurallar (kaynak: ${origin}${RULES_TEXT_PATH}):`,
    '',
    plain(rulesMarkdown()),
  ].join('\n')
}
