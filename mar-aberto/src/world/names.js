// The names of the world's lands and waters: made up from syllables, Portuguese in sound, with their article and
// their form ("Mar de Aruvel", "Oceano Tessálico", "Golfo das Brumas", "Estreito de Vau"). No name is of a real place:
// the repository is public, so a made name that happens to be a real sea, country, city or island is thrown away.
// What is refused is kept as signatures (two small hashes of the name without accents), not as words.
import { rng } from './shape.js';

const SIGNATURES = new Set((
  '1040e1y.375u5k 10rgobc.utwmi8 10rkjv4.p1abk2 10tqip.30xhp7 10vpm70.ouc7pe 10w60b.1tssg5f 10zk4q2.2wlnc4 ' +
  '113y9do.1jito3m 11c2dve.2xd1rc 11kd3i8.bbznye 11lfml0.brwrl2 11pqall.yisetb 11v6ylv.p8nkdd 12fgviq.n8c8k0 ' +
  '12g61sv.1csujof 12m30o6.2x8jxo 12m4g9.2ziudv 12pow9c.mueroa 12tqzdu.1j200yu 12u0s0.yixq7g 12w5fvz.ueb4l7 ' +
  '12y7it6.jwufqw 12zpd94.8txd0s 12zsa3f.otn9f9 130s2pj.176sjjz 13azghk.122nyes 13bwckh.1x1lfk3 13etk44.1lubkf4 ' +
  '13ja399.qbtwpp 13mqxdx.fhqa4j 13n2o27.yisndj 13psnkd.1np2fuz 13re5eg.31vs5s 13ym2s7.yivuor 14gwnov.585wi5 ' +
  '14h9c1v.19g4a7p 14o0phs.114fzqc 14pidhr.10j8kcb 14ttcss.yj5yqw 151b5lt.ouviwr 15593iz.fzy0mz 15eq2ai.1vg6z1i ' +
  '15izdxn.1jvw0ef 15qqgh5.1atv083 160ulye.vl7izg 16j2i7f.6h6qfh 16pvsxo.xqqsao 16q0gbb.vc0qkv 16qlyn0.n83r9a ' +
  '16tcgwn.zpasj 16tr2vi.314s46 16ucyc0.33o8xq 16z8739.yiwg3t 1766l7l.1his1bh 17nj0dh.10fgzj5 17tzd0e.p8vn48 ' +
  '181q4yl.veqy2f 18ec37t.eee7pt 18gjkbz.pdj1h5 18hq3v.yivtcj 18kwa1i.1st0ciq 18ps4gc.1c7cxa2 18qxpzs.cz28t4 ' +
  '18toe24.1wo9y14 1947952.pliyo0 197ht1l.133auez 19a3v0l.ivfzbj 19a5qi4.13uyviu 19aro28.alzma4 19bxo9y.15c5rx6 ' +
  '19lf0q4.310co2 19n8ukx.ouxqix 19paje.sti2oc 19sjgv9.yj45zl 1a0xx19.2utxx1 1a10f6v.fj7qj1 1a3z0oo.375o2u ' +
  '1a8g6ze.1nftjmy 1a8lp35.o7kxur 1ae22mg.33nl6m 1aeojv.ius75p 1ahedry.5s9jek 1at1ucm.2vctqm 1at7yei.33ceu8 ' +
  '1b58a6u.fqvoim 1bbllja.1l8ltgi 1bbzlk6.mmjgni 1bf0onu.2wlwau 1bh4xur.1mh8dmz 1bimwku.541lrc 1bseaka.2wiwue ' +
  '1bys3y9.1l8uj0j 1c12aco.2pmmts 1carkok.12umqy2 1cf9k3q.2zftiw 1cn4qvg.po2ck2 1cslwif.kvtu0b 1csobmz.stmuv7 ' +
  '1czp295.33cf83 1d13zo7.zs60st 1d40w3e.yj010q 1d43d39.14dpvmh 1dej45d.1vpj9u3 1dv561g.14tzlu8 1dvunfn.tyc5xp ' +
  '1e3g5jl.2x4ynl 1e463ea.1qsm2s6 1e6ac7f.5v2xqt 1e6bati.1b5r82o 1e8ftgb.g1uyr3 1ek84pc.qiql06 1eor9gd.seybq5 ' +
  '1epb1oe.aq5l02 1euhu9u.2y3iwo 1ex14de.hhxz0o 1fbarcz.yj71lj 1fmgvfh.4ndw79 1fr8t14.n26v5c 1fu67ou.1131xhg ' +
  '1fwyo5y.xra6dy 1g2u1bo.33qzf0 1gcz6zc.o7mvki 1gjw29g.31viq0 1gkt16c.do0kv4 1glntnt.yisq5r 1go89fy.1yd4d6o ' +
  '1goeivs.hot0os 1gqff7g.383ia0 1grqre4.1aplzpg 1gsaeyv.oul1sx 1gu7ng8.1u0xczs 1h4dnrz.b9v64v 1h9992f.1xdafxx ' +
  '1hcismz.2zuvaf 1hhkvdp.38ipr9 1hhr1e7.yj0o23 1hlgitn.au70rv 1hri9im.mh1r44 1hx584s.sl8v9m 1i5xc42.5wqbpe ' +
  '1i6su3o.1r6h8gw 1i7tum9.1lyyq5h 1ieutcs.nheu4i 1ik8cce.313m98 1ipjlag.q51bcg 1iuyd5.1s9bvqf 1j74yms.154r0 ' +
  '1j8sjsj.1pd92y7 1jai3je.vbixg0 1jd171v.o7zurv 1jlev4i.q8lpu0 1jnxv89.15al9kh 1jr113i.1bo10qm 1jscwdc.do90vg ' +
  '1jt05ja.yj600k 1jvgjzv.1dytj7x 1jx6ser.ze0mgd 1jxsxmu.mlepk2 1jymcti.131uan2 1k02xfl.o12lq3 1k2lmcd.2va2fn ' +
  '1kcmv9o.2tcx0u 1kg96z7.r6cgc7 1kknlkt.1eioamz 1km02yc.2puque 1knkz4i.3576c6 1kojelm.qgok1a 1krm9lp.nj0j0t ' +
  '1ktelhc.2v9wy4 1kwnjyg.329fps 1kxsejj.18te585 1l52uny.hvowvq 1lag3sr.2vprwf 1lbbk3i.15hiho8 1lrrghb.1sybkup ' +
  '1ltsux5.1q0kinl 1lxvwa.o7krpc 1lzop3x.1lh9b7v 1m00l0r.33s7g3 1m2s7ya.30ohn6 1m4z19q.103j39a 1m8k3zf.2b1gq3 ' +
  '1medjk1.1rc4nuz 1mg2uz9.355azp 1mgsbsl.316mk9 1mymwqr.38oj45 1n9c5lo.r82r24 1npzoc1.1t3z0x9 1ntj54c.pcld60 ' +
  '1o89vef.1bw2ex5 1o9xgl7.375xql 1ocupuh.2t5sdx 1oku1hc.3kxi1e 1ouw05r.19yagwl 1ovp6yd.6efqsb 1ow2gt5.acuyp3 ' +
  '1oziwq5.1pyphdj 1p3qrot.tykqt3 1pbdhwq.1lpuey4 1pdct4i.ag6myu 1pdzvd7.1jjx739 1pfqf9.1kfs9vn 1piuz1k.2wuog8 ' +
  '1pm8pgy.1p07grc 1pojr5n.375xrj 1prhty.84xhx8 1pui64u.2z9c42 1pwlo1u.375y9k 1pzu3h3.159khvj 1q5do9i.2vw9bk ' +
  '1qasut5.yiwql1 1qc4j8v.yiy3ld 1qft6ys.111k8hk 1qorlty.yjdu22 1qp1ci2.15iw2i8 1qqqyaq.hpupvi 1qy3hr8.nwewha ' +
  '1qzxssg.2tz58k 1r2beq2.pjbkcs 1raseys.2t1txc 1rfoc7e.2xevda 1rg4l5j.b6a5e1 1rheimp.1m0cq4z 1rhr2nu.vl4n1e ' +
  '1rmy7q9.2vqgn7 1rpzk6o.2xgl1g 1rs8z7.1l0ggkh 1rw20v8.v16x7k 1s6m8q9.yiyegb 1sl1l8.30o768 1snnczf.jf1e9l 1spqrl6.313kmg ' +
  '1ssdi0y.olf9yy 1stqcmn.375j8n 1sw1pvi.oa66yo 1sx06dl.r98ejv 1tcofkm.yiylgy 1td99b6.11krayq 1tg2319.1i5nzl ' +
  '1tl4eg4.otwle6 1tnrgr4.2xev7s 1tt393r.18fdjnb 1tveya6.375c0w 1txha5w.yiykvg 1tz8m6u.99cqp2 1u1o2fk.1dex0yq ' +
  '1u66mhm.1jxqt9w 1udq9t5.yj05zh 1ue2ytn.loli6n 1uea7s2.2uov2u 1ugsa3t.2t5s8p 1ukpgeu.37v1u2 1ukzk52.1lvh10s ' +
  '1ul8p51.2vqluf 1un02xv.2vqllp 1up8gfp.z4slkr 1upsc7t.pilugf 1us333s.55amla 1uy5m1k.yjbuyg 1uyrh40.wp6kli ' +
  '1v09v7j.124g6rt 1v9hopt.4m6egh 1vasx85.1cp2vwh 1vda7ob.hftu4f 1vhuzkz.yj05u3 1viruhn.33y6k3 1vjidae.yix9uu ' +
  '1vp9773.yjbl3n 1vwrig3.159v3hv 1w41khj.15mh263 1w4909w.yixa2g 1w9ai52.a0k9u 1wazfm6.1evik5y 1wdzonc.1w51wny ' +
  '1wmmkob.383knd 1wt9ito.2yg5im 1wx6c7d.1ym0515 1wzi3ma.2zfkwe 1x666lr.ncrwy7 1xi3rkn.15p0d8t 1xoqbv6.1v1pjiq ' +
  '1xpawnd.o805of 1xtndyc.q581ji 1xyexbt.yj294x 1y1eq8d.2zwo1p 1y2cyyt.o7vd4n 1y7u9jq.n22lz2 1y8pj94.1v1pjj0 ' +
  '1yajifr.19x9jbx 1yh04ks.yttt56 1yvn6t8.tovhq0 1yyb0l7.1h9irm3 21sc6o.2osca6 295ahx.yj5imx 29irwi.35vcf4 2ktzhv.lwjrpj ' +
  '2l4mpo.yjbv24 2opjp3.yiw0nz 2pd1vf.2x88ab 2uid56.1c4w4wi 2vn20.38itec 31ideq.9d6mkm 3348vx.1v1pjp1 336z85.2vpdp3 ' +
  '3cypjr.1uml5l1 3d4q5t.pfm86z 3fpwbq.h8hwoo 3gsdee.r3c872 3h6qjm.cqbc8g 3l9l14.pju3lu 3oi8jq.hn73f6 3ttlli.n869r0 ' +
  '3u9dnd.ifjsdb 3v60nc.17q0cpc 3x0i2w.nhmma2 3y2tl5.1cpgu7z 3y2u1t.ijktnv 42975d.6cgc7n 42ninw.pjujkm 4814ah.bd82yh ' +
  '4928vi.yjbv1u 4d3ayb.yj1d49 4e9a0e.o16z1y 4eeldr.15f3j2h 4j1hmj.1oz2ob7 4xf6z3.1pp84ur 52ohji.38itdy 590jbu.6fhlni ' +
  '59tv9.3102id 5hhb6u.uqvrm4 5hysuk.1cgw71i 5ih12w.2zify8 5j67eh.15t490b 5pe63y.1n32kmi 5uwds9.1c622sh 638cqe.1yzf708 ' +
  '6m0rkb.2wivnj 6mmi4s.11ei8ck 6qskqb.1ubkbt3 6ruw83.10kt1fh 6rwqeg.lpta9k 6y7ypy.2uer78 703kgz.o93ld9 761ark.33qixc ' +
  '76xeef.lj8l0b 794lk0.2yp3oc 79oxqg.2y3ekk 7bim2m.2tzkok 7etiah.1h4ekc5 7hd5bb.lvjesp 7m32ad.tkxmjh 7mw8by.96gwak ' +
  '84c9c6.14qbj8y 8k0h3i.772cwo 8kl6p8.2yg1g8 8kv8gr.11lgc6r 8kzqkk.15vst82 9aso98.2f85m4 9dkyjc.1kh6a82 9h1xjv.2xd2b3 ' +
  '9lp155.1vfq99l 9t3p5b.37w9tt 9wnrcu.t0aj4s 9zqdbe.131ln00 a00du0.1dwfa7a a20m74.stq9om a22rzs.10j0kgy a6punu.wh4p6k ' +
  'a7mbpk.o7g8re a8okwd.1xya8ap anskhw.vhl9fm as70uu.1jxl0va at48qz.qvg611 axypnd.2ymv0v ay7i2m.2t54e0 b3b8uy.f5hxey ' +
  'bfhxk5.2ycjkb bgco22.19fjs22 bx1jwq.o0tcuc c1pkiq.mublb0 c836wd.8zes9n cchnac.5qwkl6 ce8rv9.yiswzf ckligj.quigx5 ' +
  'cuojf4.yiwyek d6i7od.67p00z d86xcu.q8in84 d8lod6.dd2vhc dbc630.398ayw dc7y5b.qrz7ap dcc607.1xdf6gz dd1om3.pfcsod ' +
  'dr11uz.yizcqr dt3lk6.358yi8 e0cgv7.7zmof e4x6uk.2vwgae e6iiqd.104byvx e8cniy.17wshge e9rhgo.depraw ekjqrj.t0iq7p ' +
  'el51ae.1p9mroy ers284.4c4hok ew1fwr.x89qnt f0bxjp.d4wy15 f45bt2.11pwon6 f92k0f.yiryx3 fif0v7.37v2rt fjfmp4.yjbmlw ' +
  'fluheu.rhenkk fn29n6.rykq10 fn4w9o.83z640 fqgevy.2q22ce fw43um.1xxi130 g08szz.f39xp7 g0oqsg.1mp2ol0 g0qfhs.yivfoa ' +
  'gelwsf.xx33wh ges07k.sppige gj68f8.vidnwo gj6i5h.r7vp39 gjfb1z.yiss55 gk3l5k.yisrz2 grsrna.oajc5s h01ujm.o8zi84 ' +
  'h99ak8.os701k hkq9y8.4vuxo6 htj3to.p0vl4y hubnq1.bis53z hw9deu.fliwei i5oy5e.igs6ia iaifv6.2zier8 iasgi5.287fbx ' +
  'iej5yz.kez079 igauwr.2uesm1 il31qb.1ggd095 ioyi7h.2qgtpx ivcx0b.loikgr iyzgcf.1rdpj7x j0t8kg.2x8gxs j245fb.1ci3dt3 ' +
  'j7r9by.1b6b3ha jfgxoj.yj1esp jfiubx.1isbrpp jg0oy2.yj3j0a juqx1f.zox7xb jwl5hn.nhqbof k5k9zw.otrkys ki2eur.1hlk8j3 ' +
  'klkchn.2zlikh kqi8fx.2ppox5 kwsrtm.vebjig kz0hat.yj20i9 l3vcch.375xpt l3yjm9.33qnhp l55s3k.k55c8q l5ruun.19qjltz ' +
  'l6kc0k.1lbjxto lcmv1w.1uh09d8 lgx3qc.2vy73i lv8u7.nhhbl1 lvk1gs.o5irzq m1jjxj.nn0esl m6hyp7.1br7295 m6w2ao.33qnrw ' +
  'm9n0k.1lyie2k mdflqz.m0igsd mj0bx8.850c0k mj0skx.2xcksv mjziq0.n1zs2m ml6rtm.2v3umi mmyq3h.nq7bsx mnh3sj.1vcgbo1 ' +
  'mo6x5d.zmgnix n26k4v.14pztnx ncv4e4.cur28g negxay.mvltn4 nek2yo.313g3s nk31bg.1luj0co nnuq2h.2uedov nrk4cy.pfmdcy ' +
  'nrvozz.yixevv nrvwu.mg3rfg nryb5o.1m7n1tm ntbuym.1xodfmu nus9jc.yivng0 nx7pl1.1jgi6ar ny7zex.14mnold nyf7ag.lqh6y4 ' +
  'nzqofk.12ysofy o0v5yi.1t8iwp0 o5q693.1tenkrn obklxt.1mhnon5 odu1nv.mvrq5j ofe0g2.33qniy oludjr.2psxmt ouhubs.2vq7lw ' +
  'ov8qm9.3djbz5 oxaikc.7ep13e oyqob8.yivng4 p1x0nl.1l5fncx p2dodr.1t27x0d p3lljl.iufne3 p71k2p.2zfutv p7unm3.1w8h89d ' +
  'pk7wnq.38ityk pnfzz2.30fgya ps6n3k.yixwhg pu23i4.382jr2 puhgfx.1dfgr01 pxuays.ws3iw4 pyagl3.2s4u9t pzj8k1.2vwkhz ' +
  'q48ye9.wmivnp q52mfr.1pudnor qc2hc7.r1ungd qizrl8.xz01kw qkdkag.1pzcqbk qloz8e.57svz4 quiy78.2ppoyc quuia4.2ba5gs ' +
  'qvxqwj.15lq5v1 rmge77.lwy5od rp16ju.yj2jce sakpas.y98yh0 sc3xlg.38itya sd8ss4.33qlb6 spdveu.1bwi2by sr6dop.zs7qr7 ' +
  'svwr7r.33x6yp syvizf.1as898d t1pa7v.2luemd t4u1px.otwu59 t5zsp.1gtxum5 t7i72m.g3fm1q t8iast.cbptkt t9i23v.yj74xz ' +
  't9votc.fhprm8 th0jxm.12uoe8w tqr3ic.mvpzga tuchyw.1v6t8hu tuq6v2.2te794 twcd22.2xf1vy tx01yd.zs5edt txjeym.1gikwpc ' +
  'u8tsrn.p1s91f uca73e.2y3yky ucez0u.vlykcg ucl1w0.yjc9mk udufvr.qjozyb uh2pxp.1y0w5yp uh5ycb.jnaptr urv6wr.1c4zmm7 ' +
  'uxl28m.xqtie8 uyfsdo.yj0b3k vmut1n.49se75 vwzn89.375mzj wejhpv.14b2koz wlrwmf.hhnitb wp2530.y5cpz6 wseilv.11jybix ' +
  'wwdq5p.1by53e9 x14hyk.1jf00fy x17mw4.1id59v4 x5uaqc.2t6uni x8ejry.q841dw xewg0k.yjc8zu xibqy4.v9x182 xmfhsy.12v2lg8 ' +
  'xqyuuw.88wfm4 xwrl10.10gn7a4 yir03y.2g1nre yjzws5.glnzbv ymfca9.12z853v yyz6lq.2xhkj8 z1gf27.12ozb09 z2rrk3.1gvbh7 ' +
  'z37p3w.18vtcv2 z96f7d.stn8sh zm1ac4.1k7jzns zoqpz0.pyn7ia zp73vo.2tds5c zpqb9a.nj0a3y zybcnz.yj27ir'
).split(' '));

const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const sig = (s) => { let a = 2166136261, b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = (Math.imul(b, 33) ^ c) >>> 0; } return a.toString(36) + '.' + b.toString(36); };
/** True for a name (or any word of it) that is a real place's, or too like a common one to be used. */
export function refused(name) {
  const w = plain(name).replace(/[^a-z ]/g, '').split(/\s+/).filter(Boolean);
  return SIGNATURES.has(sig(w.join(''))) || w.some((x) => x.length >= 3 && SIGNATURES.has(sig(x)));
}

const ONSETS = ['b', 'c', 'd', 'f', 'g', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'z', 'b', 'd', 'l', 'm', 'n', 'r', 's', 't', 'v', 'br', 'cr', 'dr', 'gr', 'pr', 'tr', 'lh', 'nh', 'ch', 'fl', 'pl', 'st'];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'a', 'e', 'o', 'a', 'e', 'i', 'o'];
const LAST = ['a', 'a', 'o', 'o', 'e', 'i', 'ia', 'ão', 'ei', 'ou'];
const CODAS = ['l', 'r', 'm', 'n', 's', 'l', 'r'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ACUTE = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' };

/** Nouns the waters are named for: [singular, plural, gender]. */
const NOUNS = [
  ['Bruma', 'Brumas', 'f'], ['Calmaria', 'Calmarias', 'f'], ['Gaivota', 'Gaivotas', 'f'], ['Tormenta', 'Tormentas', 'f'], ['Maré', 'Marés', 'f'],
  ['Ressaca', 'Ressacas', 'f'], ['Neblina', 'Neblinas', 'f'], ['Salmoura', 'Salmouras', 'f'], ['Aurora', 'Auroras', 'f'], ['Chuva', 'Chuvas', 'f'],
  ['Quilha', 'Quilhas', 'f'], ['Âncora', 'Âncoras', 'f'], ['Vela', 'Velas', 'f'], ['Escuna', 'Escunas', 'f'], ['Cinza', 'Cinzas', 'f'],
  ['Espuma', 'Espumas', 'f'], ['Sombra', 'Sombras', 'f'], ['Lua', 'Luas', 'f'], ['Geada', 'Geadas', 'f'], ['Saudade', 'Saudades', 'f'],
  ['Coral', 'Corais', 'm'], ['Silêncio', 'Silêncios', 'm'], ['Vento', 'Ventos', 'm'], ['Naufrágio', 'Naufrágios', 'm'], ['Farol', 'Faróis', 'm'],
  ['Albatroz', 'Albatrozes', 'm'], ['Cardume', 'Cardumes', 'm'], ['Horizonte', 'Horizontes', 'm'], ['Crepúsculo', 'Crepúsculos', 'm'],
  ['Esquecimento', 'Esquecimentos', 'm'], ['Lamento', 'Lamentos', 'm'], ['Poente', 'Poentes', 'm'], ['Nascente', 'Nascentes', 'm'],
  ['Segredo', 'Segredos', 'm'], ['Trovão', 'Trovões', 'm'], ['Lastro', 'Lastros', 'm'], ['Mastro', 'Mastros', 'm'], ['Temporal', 'Temporais', 'm'],
  ['Inverno', 'Invernos', 'm'], ['Orvalho', 'Orvalhos', 'm'], ['Sargaço', 'Sargaços', 'm'], ['Cormorão', 'Cormorões', 'm'],
];
const ARTICLE = { fs: 'da', fp: 'das', ms: 'do', mp: 'dos' };

/**
 * A namer for a sea: every name it gives is made once, so no two are the same, and none is refused. `seed` is the
 * sea's. The order the names are asked for is the order they come in, so ask in a fixed one.
 */
export function makeNamer(seed) {
  const r = rng((seed ^ 0x6e616d65) >>> 0), pick = (a) => a[Math.floor(r() * a.length)];
  const taken = new Set(), usedNouns = new Set();
  const word = (syllables, hard) => {
    for (let tries = 0; tries < 200; tries++) {
      let w = '';
      for (let i = 0; i < syllables; i++) {
        const last = i === syllables - 1;
        let v = last && !hard ? pick(LAST) : pick(VOWELS);
        const on = i === 0 && r() < 0.2 && v !== 'u' ? '' : pick(ONSETS);
        if (on === '' && v.length > 1) v = 'a';
        const coda = last && (hard || r() < 0.4) ? pick(CODAS) : '';
        // A heavy ending closes the word: "ão" and the diphthongs take no coda.
        w += on + v + (v.length > 1 ? '' : coda);
      }
      const name = cap(w), key = plain(name);
      if (name.length < 3 || taken.has(key) || refused(name)) continue;
      taken.add(key);
      return name;
    }
    throw new Error('no name');
  };
  /** A proper name of two or three syllables. */
  const proper = (short = false) => word(short ? (r() < 0.6 ? 1 : 2) : r() < 0.55 ? 2 : 3, short);
  /** A made adjective ("Tessálico", "Aruvelino"): a root that closes on a consonant, with its suffix. */
  const adjective = () => {
    for (let tries = 0; tries < 100; tries++) {
      const root = word(2, true);
      taken.delete(plain(root));
      const m = /^(.*?)([aeiou])([lrmns])$/.exec(plain(root));
      if (!m) continue;
      const out = r() < 0.55 ? cap(`${m[1]}${ACUTE[m[2]]}${m[3]}ico`) : cap(`${m[1]}${m[2]}${m[3]}ino`);
      if (taken.has(plain(out)) || refused(out)) continue;
      taken.add(plain(out));
      return out;
    }
    throw new Error('no adjective');
  };
  /** A noun with its article, not used for another water: "das Brumas", "do Silêncio". */
  const noun = () => {
    for (let tries = 0; tries < 200; tries++) {
      const [s, p, g] = pick(NOUNS), plural = r() < 0.5, key = `${s}${plural}`;
      if (usedNouns.has(s)) continue;
      usedNouns.add(s);
      return `${ARTICLE[g + (plural ? 'p' : 's')]} ${plural ? p : s}`;
    }
    return `de ${proper()}`;
  };
  return {
    /** The name of a land (an island). */
    land: () => proper(),
    /** The name of a continent. */
    continent: () => word(3),
    /** The name of the home waters' own archipelago. */
    archipelago: () => proper(),
    /** The name of a water of a kind: 'oceano' | 'mar' | 'golfo' | 'baía' | 'estreito' | 'canal' | 'gelo'. */
    water(kind, side = '') {
      switch (kind) {
        case 'oceano': return r() < 0.7 ? `Oceano ${adjective()}` : `Oceano de ${proper()}`;
        case 'mar': return r() < 0.5 ? `Mar de ${proper()}` : `Mar ${noun()}`;
        case 'golfo': return r() < 0.4 ? `Golfo de ${proper()}` : `Golfo ${noun()}`;
        case 'baía': return r() < 0.5 ? `Baía de ${proper()}` : `Baía ${noun()}`;
        case 'estreito': return r() < 0.6 ? `Estreito de ${proper(true)}` : `Estreito ${noun()}`;
        case 'canal': return r() < 0.6 ? `Canal de ${proper(true)}` : `Canal ${noun()}`;
        case 'gelo': return `Gelo ${side} de ${proper()}`;
        default: return proper();
      }
    },
  };
}
