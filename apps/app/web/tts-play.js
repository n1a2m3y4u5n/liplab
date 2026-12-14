// 공용 음성 재생 모듈 (Ming-3.0 사전 생성 음원 /dev-tts/<sha1_16>.(m4a|ogg) → 서버 실시간 생성 → 글자 말풍선. 기계 음성은 개발 서버에서만)
// - 사파리를 고려해 m4a(AAC)를 먼저 시도하고, 미지원 시 ogg(Opus)로, 파일이 없으면 서버 실시간 생성(/api/v1/tts)으로 넘어간다.
// - 속도 조절은 playbackRate + preservesPitch=true 로 음높이를 유지한다.
// - 자동 재생이 막히면 '소리 켜기' 안내를 한 번만 띄워 사용자 탭으로 풀어 준다.
// - window.liplabSay 로도 노출한다.

const TTS_BASE = '/dev-tts';

/** 순수 JS UTF-8 SHA-1 (HTTP/Tailscale 등 crypto.subtle 미지원 환경에서도 동기 동작) */
function sha1Hex(str) {
  const utf8 = unescape(encodeURIComponent(String(str)));
  const n = utf8.length;
  const words = [];
  for (let i = 0; i < n; i += 1) {
    words[i >> 2] |= (utf8.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8);
  }
  words[n >> 2] |= 0x80 << (24 - (n % 4) * 8);
  const totalLen = (((n + 8) >> 6) + 1) * 16;
  words[totalLen - 1] = n * 8;

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Int32Array(80);

  for (let i = 0; i < totalLen; i += 16) {
    for (let j = 0; j < 16; j += 1) w[j] = words[i + j] | 0;
    for (let j = 16; j < 80; j += 1) {
      const t = w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16];
      w[j] = (t << 1) | (t >>> 31);
    }
    let a = h0; let b = h1; let c = h2; let d = h3; let e = h4;
    for (let j = 0; j < 80; j += 1) {
      let f; let k;
      if (j < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (j < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (j < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const temp = (((a << 5) | (a >>> 27)) + f + e + k + w[j]) | 0;
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = temp;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }

  const hex = (v) => (v >>> 0).toString(16).padStart(8, '0');
  return hex(h0) + hex(h1) + hex(h2) + hex(h3) + hex(h4);
}

export function cleanText(text) {
  return String(text || '').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
}

export function keyOf(text) {
  const clean = cleanText(text);
  return clean ? sha1Hex(clean).slice(0, 16) : '';
}

// 사전 생성된 음원 키 → 길이(초) 맵 (생성 완료 후 자동 갱신, 음원 파일은 /dev-tts 에서만 제공)
// __KNOWN_KEYS_START__
const KNOWN_KEYS = {"e6480facd1ac8169":2.829,"c66b320c9c58d6b8":1.492,"b09976d4803b6809":2.2353,"d57ad148472a5c8f":2.2253,"8fa392754d4ff894":2.1705,"bf9e9c8410951cf7":3.0584,"859995ccdb62bf42":2.6394,"e9c4d7a94d69f002":1.921,"d44a4836d3880d62":2.4658,"a2cdf98a1e68f604":2.38,"611f2fe94e95f71e":1.6217,"8063eb9359fe1148":1.7863,"df1167e3a10a8ba6":2.3151,"a8212149bd62b4dc":1.6167,"26ec9ac0f10d29b6":2.1206,"8bebf773bda11fec":2.4099,"75bbe96375631536":2.2503,"d90b9750c88e7d2e":2.1256,"f02f8c12c0f72a6e":2.6943,"2840ef1c5e7b9b0d":2.9587,"abe57d786e7ad68f":2.5845,"84f13bbbe044c5f0":1.6616,"64aeabb8aa792369":1.4271,"2f4621ed195af973":0.6606,"4c537d1314627e3c":0.5541,"9b7d34baf22d78dc":0.604,"95471f6b0a1f1bda":0.6489,"7977ad75e99bef27":0.7537,"be6b235a02746233":1.3922,"4118d67c96ecf149":0.5791,"6c0cd2af1e1b5cc0":0.9233,"9a0f8a6048c53ee0":0.6639,"69d9f41b119819cd":0.7437,"b837fba050397f31":0.5591,"ec488add9d1dbf8d":0.5841,"a862646b2e3bfdb4":0.4743,"9bed732d368a1481":0.5541,"f743af38a9344d9f":0.4993,"2bb4ab46ae0f6bd6":0.5641,"8ca534dba12fa070":0.5741,"df4db2933c8046a5":0.7537,"f45277c6441fd13a":0.5841,"fd855fa0469e44b0":0.6339,"4aeffb98e3b47298":0.5641,"eec69a798ea5a12b":1.7664,"9202402d9578ca18":1.6267,"3a40f80f73ba3168":1.4172,"3845248e2861308b":0.5641,"e30db5c581580e16":0.6456,"9e4bb560ba94ddb5":0.5242,"efd23dd5edb260c8":1.1527,"8198fd54dd02ae6c":0.686,"22dc88963b989564":0.5541,"27916ecc49ecdbeb":0.6589,"c94aacfd9480466a":0.5791,"811e029344582f58":0.5142,"9867f2e28aaff5a9":0.594,"db4f4e1c81a62e5d":0.4843,"7dcadffb9083f29e":0.4943,"2f3a267165702c7d":0.6959,"962b85a6b0bbce04":0.5691,"3dc903222d1be714":0.614,"89ee069631db831f":0.4743,"1283cbaee7242813":0.3546,"7ae1a5a07dbce84f":0.4993,"d9e3afc203fdd089":0.589,"5706f152001e8d85":0.5342,"b7f28eb2b6015780":0.5242,"241ded72b323c2c2":0.4593,"b3576909072ef282":0.5142,"6e9d56454f041b6c":0.4494,"3c982b52bdc0de09":0.4793,"f364674308c25f61":0.5691,"0eb7f05e08d1f31c":0.5192,"d973068562e4f069":0.3995,"3127bf62a3a1b9e4":0.4993,"59463e84fb8fa684":0.5541,"3299d0c5f4f33ae3":0.5741,"7a77be30407d5bf5":0.609,"4dcf6be28b6cda83":0.6389,"0f3bf77d6153a8a7":0.589,"90513ec9f19163df":0.599,"f2b9ae62ddcb1915":0.5957,"987f733776e4df2a":0.8905,"b38f3d075119fd38":0.629,"2c96b0a0898f19ff":0.8135,"9743102efe6fb25b":1.063,"02548ec24efc370b":0.8934,"dfd23aa8dd8c4e1b":1.1877,"037204dae4a5c7e0":1.038,"153ff43ea00e9b01":0.6639,"4672972ea1f74bfc":0.5441,"cfc2df5c1da92ce8":0.5741,"8eb09d166479c7a7":0.5691,"2b582952069c274d":0.7138,"97a7500406253fd1":0.6739,"375c1436c3be5521":0.7437,"4a3ea882accca7d8":0.4893,"71c706d652114993":0.5691,"196c53c8f98a5eee":0.7209,"3ac4293ba5f000eb":1.4271,"d234f1a13130cef5":1.502,"e9a95de0add7606b":0.9333,"c2200fe81cdc8cf6":1.6017,"47fc613c71665829":1.5269,"90cf5ef5155ec375":1.2126,"e53e643c131b8fe3":0.9333,"785d85930adf0142":1.256,"33e273aba2bd51a0":1.5868,"2c500600847c2699":1.507,"2d7f112ea8ba77b8":1.1627,"5d12b208e550654e":0.9981,"445026a1e411bb5b":1.5868,"88b028752374f099":1.3922,"27122a203445d022":0.9083,"75b11647e539d0eb":1.0081,"bac0bccc668cff30":1.3174,"6fce2d7f20d0314e":0.9183,"21a6a6f186acb16f":1.5369,"d25cb95453881622":1.6816,"35a9641428e78745":2.0058,"ab5ee0288c9fd344":1.4022,"0901a64d4aaeac85":1.3573,"71a6a63eb7092925":1.6117,"603d71f252fafb88":1.7464,"e31cd29b28f729cc":1.5419,"7a8dabb347149f28":1.6566,"bbd7622d2ac8d3cc":2.5596,"500b0036d045adff":2.7342,"15a5f9e09f8b906a":1.3124,"062aa0fe176c513d":3.1183,"a4fd84f9966e3eb1":1.2675,"1aea19c1d96c8a85":1.507,"819c2227c1e8be4b":1.3324,"5c6fff1e7544b4d1":1.2775,"dd373d4aaafccc3b":1.8711,"2187d248b865b8d9":1.1378,"6ef137eb6e03eddd":1.502,"6dac8bab95e8f539":2.1455,"96d09bdca4a1e7b0":2.0607,"04ca41f23af8cf2d":2.4149,"26bd164a401682e9":2.0058,"f3a53271e04d6f43":0.9532,"ecb407153b206f1a":1.043,"34f8ebc79785bce7":1.9759,"c8daefb671a339bf":1.9759,"73d9d8cb05c3eee3":1.3723,"10a609a3823fd6d4":2.5695,"9ac495fc8eecd6b0":2.809,"02e069d54f7f51ce":2.5396,"b8855c5e9a9fab5c":2.799,"7a6c041b22ec2d7a":2.2303,"09de3e162f7da8e0":2.7142,"e37d76a8862fb64a":2.6743,"1c0dc4478e74469c":2.1455,"7e0bac80b4436694":2.7541,"67a7cbb1ee5d108b":2.819,"fa8e13fb5e5b406b":2.7541,"47c0807497e1f846":2.799,"9f208da796016d03":1.8612,"0506a944829799f4":4.1755,"1b81a6421d975b04":4.2856,"73fb6020e62df71e":4.4802,"66f85e420697a3eb":4.4253,"f5d6227a78d8e533":5.0639,"da1d2d69db411d3f":3.7519,"27374cdffbda9c04":4.8444,"669f4151233dd5d4":4.2657,"ef23acf8ccd2b29e":4.59,"ff40c3c9a0798907":4.4203,"37ac9a60a3fc71f7":5.3133,"6f7645910718c7aa":3.8367,"852b3388a9d189a7":6.5455,"1163591e77e628f1":4.6798,"0e83ea2e4e4a622e":3.9564,"320f8e2128d4d579":3.7369,"f2349219952acb59":3.712,"0ff9431c7ede7409":5.2185,"7b140e6a25cbab29":2.9038,"7a0892e87edaeea5":4.8294,"2feb946b40a94437":2.7959,"4cd115ee1ebd0356":1.946,"ce8a3305e3f91905":2.1754,"a8ad3e83aeb974cb":1.6915,"4bc5d65ee3912d08":0.5541,"ccf0c3a2f89b7a04":0.8705,"c2a643dc22879f36":0.9033,"5ee99b18a8daa0c1":2.4099,"6265399706804362":3.0235,"78c6b392af590cbd":2.2503,"8765ae30dda8894e":2.7491,"83dcfda67703b3fb":1.477,"571cf39562832acd":1.7963,"74d166b3613d639d":1.9559,"db295a8b5addcde1":2.4598,"efe92d8ad391e2f8":2.0208,"fea709be5f29c3d0":1.8661,"0d0e97c056f67daa":2.0258,"bee69d9805d14e0a":2.3201,"0bf4e8936f20c53c":2.1056,"ba8bca53673bc5bb":2.819,"ba3deb112af257b2":2.6643,"a385d666db8fd294":2.6444,"b85c8d6a7214bd96":2.0008,"8dde7b8859c09075":2.6244,"4eb166aa2808e637":2.385,"823943ecfe9fd287":2.7641,"ea01c124442a7ae1":1.6417,"24c4b28dc6783dc0":2.6294,"35443189f018ba9f":2.1006,"c2702f33add1d712":2.6843,"3c3c63dd5501e246":2.2902,"fa288d6edd8b431b":2.6843,"0ffbfa5574c3fe5e":2.8888,"5c8e92d6737dadfd":3.4775,"847669396c83fca3":1.7414,"5bbc3cb3a9089787":2.39,"51485ebdca7eb862":2.0407,"0593a62230da467f":2.7441,"fce721f17c1885f5":4.5101,"1f6ed04a365bf894":2.2905,"305bdc429a8a1c9c":2.2752,"23e3b1e7794bea74":4.3006,"6bea688e6ea4369f":1.6915,"f535c1bf863a9e14":2.4349,"29c4db73d91829f6":4.5051,"3019db36dd805965":2.5047,"c72561bc10d9b502":2.1206,"0b3e0cd1358b303a":4.4403,"cc2f5e936a2b27ab":1.9609,"acb07298561a8e1c":2.3051,"6e20b26b2084baf9":4.9192,"eca26596cb42f69a":2.6743,"036321257fbf14bd":2.2553,"1380d9145ebbbd3b":0.7287,"54aa6c4e8de39531":2.1854,"c04d06a23dfe9525":2.3401,"4061e925e2b47ee7":2.1355,"11c41eebd954c482":0.7986,"24206bd49137d602":2.1804,"0d95e2ea4bf7fc9d":2.2453,"236b0fb57165ffc6":2.1006,"a0a0c5ec5766b5c2":0.5641,"17f081da3a55f79a":2.2652,"7387e993e6be67a8":2.375,"b1ad078f2db53dd4":2.3051,"ebf008d37bba4904":0.604,"55a94635dce664dd":2.2453,"db4ccb28467e54af":2.6943,"ad1ed069b0236236":2.2154,"3d2de1bb7628901c":2.5197,"3810cb4de19cb54c":1.7414,"fc02e8c6fc4e1fb9":2.1305,"56ebb00fb15faccf":1.5768,"d6b50d82ce813046":1.8462,"a18b0da39dd75d7b":1.6067,"6e08140bbd75dcd9":1.6566,"fc16b28099d58d16":1.926,"6ff45cb5bf9683fb":1.5818,"43c48e7ed2f0e737":1.6367,"93f73657e2a4240a":1.916,"808d93005659b73d":1.6816,"0ecc77ca37c5297c":1.6516,"93ec453c21564815":1.6067,"02bb45e87b3b4a66":1.951,"cc2e56e208caccb6":1.7963,"1303ca19f95011b8":1.8562,"e22c44709a8f15d5":2.1006,"1374ff246e268a6d":1.8711,"fb9e33ce4009ed39":2.9237,"38ade249c4abb2f5":3.5872,"7913b5f2be2e0f67":2.819,"4fa7c3cbc8e34b82":3.7219,"3ebe27f559a4b9ac":3.3079,"7838f1a1789485a9":3.4924,"4c1d69d674046df9":2.7841,"735e2f16ed7e2b23":3.0135,"d24782c79422dbc0":1.8761,"d439f50e4843a584":2.2453,"b3a7217173930cd3":2.0607,"97ebe1cb3979e3b6":2.7142,"7a9623db113d9fd1":2.4099,"c7827e03ab69fdc7":2.6593,"1ccc439d960b3590":2.0856,"3a85c6a6ce0856b8":2.6993,"292cdafb0296cd5e":2.2602,"8b518dbb4cea5ad1":3.1782,"41216554635be627":2.9587,"0854569acc26277d":2.6943,"08906e22553d385c":0.604,"c75502f890f05c28":0.3546,"b9b75cbab5dae485":0.8933,"02ff81f570ce4e4a":0.2947,"4d65d9d943565249":0.589,"8ce645272059ed99":0.4843,"1fcdc9dae26fdb21":0.4444,"4d705fe18cbddd5b":0.5042,"374a498946764a49":0.614,"15802872b87a5253":0.5458,"0b877b72141806d6":0.5741,"b6372707ca0a87cd":0.5458,"b9e40662c703cf3b":0.5741,"5664a634af5f82c6":0.3396,"24c61cc2cfb1a301":0.8634,"934f9d188f6e3e33":0.8784,"9fa798c4ca71f32d":0.9283,"84ed8394a04786e0":0.5441,"633bae7750fc8a2a":0.599,"28ea0681ee7433c9":0.6007,"ae511b6889e63eec":0.5408,"dcd39bc837658f6d":0.5741,"0f3529c115d51b4d":0.6489,"3a006801ccb03bf8":1.1577,"96a0479616b9046f":0.609,"c1ed58fcf6592c92":0.8335,"5d626bc3f78aca30":0.5342,"f7058e2e507519b1":0.589,"7a83acced490f664":0.609,"cd116a0a54aae2b3":0.6838,"134ff43db175401e":0.7936,"ec1367b7f1f23600":0.7886,"7dcb3c99481ca826":0.594,"cb7ae1184c5d4b3b":0.8933,"b99482aa55a28b13":0.614,"27004cb5ed51d503":0.7038,"4b917d2ec496b0d2":0.8135,"e0d213d2b3b33a22":0.7637,"0f0aaf7cdb6c258a":0.6389,"cd50df96587bbacf":0.5691,"208485813fc066a9":0.7736,"c36a7c1eae31a348":0.8085,"f9a9e084c8c9593f":0.7587,"8858998de31c6123":0.5142,"44650a9694bae65c":0.7237,"5d3126b6e5546608":0.7587,"792e7e43e56520a3":0.8485,"358f5aad8d273431":0.7836,"acbf561377d3a02e":0.4843,"b7ea7c912c4a4c7e":0.7237,"cd8e276088022438":0.7188,"e89cc866baabe6c8":0.6888,"7f59141000a410e5":0.7138,"0e3301813779e615":0.7437,"6587001da0ea9954":0.7736,"7e3ccf684e2d550c":0.7786,"a1903842c9508ca9":0.9333,"e8d6db73f3d315d2":0.7537,"4986b5cb37522cd1":0.7836,"41b8571319f2bed8":0.9732,"450f3c800dc76989":0.7537,"42310b3f793d5b3d":0.7537,"7793930c9db9f986":0.8385,"14f8a04bab190fe1":0.9083,"ae35168837d5aaeb":0.7986,"6c147ad625971e98":0.599,"3d5f8b17178083ac":0.8385,"a72db7d667481393":0.7437,"fd8a99f5ca236ba8":1.1977,"d44d2df6b999a6cb":0.7587,"b3efbbd5bf30f266":0.7254,"19b5f2f7f339d8d0":0.9482,"2bdce5e8cc42ebd1":0.609,"55ea1fd8d6008cd7":0.8983,"e9e01e28dd54479c":1.3324,"b68960dbdb0a99bc":0.9981,"04de6fff8b3cdbdc":0.7287,"9ff5758efe708e79":1.2076,"199a4e0675197e98":1.3822,"c0b11a7a1638ad00":0.7387,"c30595ff0be3c4a8":1.5918,"0d72748cc6a224bd":0.7487,"1dcbc740f3427c70":0.9432,"69d7538d589154f7":0.6788,"e671aa59d9904b14":0.7038,"42367725c51d2535":0.6988,"438910c72d12892d":0.6788,"7074a3187094d4ea":1.6666,"722faaaf4308514d":0.5741,"e45b66a020585d9b":0.5591,"dbdea1ca5ce190ad":0.6988,"91356f50dbc360b5":0.9133,"d855124cba1f1a13":0.5791,"267292e14ef0a6b8":1.0979,"7eb3602edab982b4":0.8335,"b2f39f4c724e1bf1":0.7786,"27a36aee2831cdd7":0.599,"415aca34e54e97cf":0.7986,"d30e87e3abd235e2":0.7487,"06218b64b222016c":1.7514,"90a14b9e348aec57":0.599,"bcdb88a09c6bae95":0.7038,"138e57caed0012b1":0.9133,"100c376789722729":2.0856,"e466ee861125eee6":0.9432,"09b0310befc32909":0.8957,"14d156de9d546711":1.6965,"69e7b565551e0938":0.8534,"60c209ec7eb7afa8":0.5591,"30b7538f65b1fa69":0.8235,"187377bc58634563":1.502,"1e443e8c5d21a95c":0.8508,"f1c7fa62465b27c6":0.9981,"f2944a6013cc2b3c":0.9432,"16f66ac24b867cf4":0.7686,"28d169bc6e2c7c9f":2.0158,"ae80458c38140772":0.8085,"7cb865d23b51a432":0.7637,"c90c9318920f69df":2.1555,"25e7ed419aa08a37":0.8734,"17096479a77bf8e5":1.7015,"2fb44472097b28b5":0.7836,"a13be2297fb751b1":0.7686,"bc93fe5d2865f974":0.8408,"4102c685c74539d1":1.9759,"3ea26d9a6ddd3dd7":1.0979,"81f0a7efeaf6e782":0.8036,"a06231c93f522728":0.8036,"48943f367b7d3db8":0.8285,"155b9d76f4aa838e":1.0031,"df3ce8746f2dbe10":0.9682,"4a3970420c818a59":1.3523,"3bdf9e8a53ced5d5":0.599,"887c8a223a25c018":0.7836,"443fdca3d74c930d":1.1977,"e813b4c97c5ce50c":2.2203,"1e0945d7a0507264":0.8884,"271d3dcb82dedb9e":0.8335,"dfaeebe7f83cf51d":1.8312,"c40c42b0965e1b3f":1.1528,"4c1cb7dc5654778e":1.1578,"0dc2bbace8f20de1":1.946,"cdcd3e923ec16062":1.3723,"ef56f9e82db6a1ca":1.048,"0d8c84901cf30a4a":1.4271,"eda8a17f2ce478e2":0.8235,"3658ffd36136f73f":1.6866,"c5b3f09337e78457":1.3124,"82300161875b4b0b":1.3623,"8a74bfb39d5b33fe":1.5469,"e6534294abac368e":0.7537,"f40e371bbfe94afa":0.9083,"342f08c1bebd252b":1.3972,"15c18dfab02afbc8":1.6267,"188e0310af574f8a":1.3773,"ab2ecbcd322ba5cc":0.8235,"fe0ce8958399c16e":1.4122,"dba0852eb224994f":1.1278,"7b3afc80bf7dd7ba":0.8385,"35a78a0f5848af37":1.6716,"059ee37f8be72db7":0.604,"b112e87312f0b642":0.9432,"c08f2e07c1816dec":1.0929,"48a9a6aea377c9f4":1.3922,"1010dcf1d4ca2ecc":0.8285,"91d0b7ba2d361d33":3.6621,"d050b96fc33eac39":1.6566,"3d7b87020050b384":0.7886,"e978e32c0c6952ab":0.7437,"9f6f89dcadd53124":1.3224,"2872a36818aa6a1f":0.8235,"f0d55954013f2e70":2.2652,"dd410749b82a599b":3.2131,"21f4fecae52a6ca3":1.7963,"ee8cc5734aa426da":1.4621,"985510a619d392a8":1.8362,"15bf97fdb4b62f86":1.6915,"a2d43aed362b46af":1.6816,"6dff3a809447a53f":2.0358,"48558e96c36532c2":1.8462,"1f6b5a095a297ff8":1.6965,"36742cfedb3bd1b5":3.6172,"8570dc911c6ea8ba":4.2158,"912ecc0dc2694976":3.253,"6967227393af8b32":3.4974,"a46371b32f601eda":1.6317,"93537a663f6a0499":1.4421,"94728d47d43f74c1":1.9859,"e4e8cf976d14bb4e":2.9637,"5d1013bc1253bee1":3.1931,"a9a75a71e2f533f4":2.824,"e89cdbca24ccb96f":2.9587,"82523793c734d5ae":2.7741,"db043930bcaaa528":2.7959,"0c24aea1304631ba":2.2503,"35ef221a8ca1fd0c":3.1283,"8e567e814eb1b69c":3.1183,"6ee08df80a74242d":3.3328,"d51aaee8cf8fd8f7":1.7614,"7cf567877da05376":3.4725,"0ba1ca34ac3cfaa2":3.8117,"b054d0a0d2daa621":2.9138,"842459b7a3ffdcbf":1.5419,"0042e1199a0903e3":0.9432,"fd57c7f29af7afa7":0.7886,"735c1e670f007025":0.5491,"77f4df2c9b001f41":0.4244,"e8762a25919bae2e":0.4593,"57407f69ace15b91":0.5392,"20d22371e056c2e2":0.5441,"c6d6e215b12b8883":0.686,"31618a088b272361":0.5741,"749d1d3fd7ce2610":0.5541,"237147d67d8f1592":0.666,"61569786dba5785e":0.686,"e8b701a2830982f5":0.5491,"ac7af91d5c202d9d":0.4943,"b4b698a9dbcf4f87":0.5392,"5aa3faba9660e094":0.4943,"fd3f39225f4857e7":0.3496,"ae74b19eddb29036":0.5541,"940eb7b3187e5f50":0.4993,"c72996aa45da0f03":0.4494,"11600c9ada779d9d":0.666,"63948d05b106befc":0.7209,"529ec67749156c38":0.599,"2764b9db332a462e":0.624,"fb1a4346f36a3583":0.4194,"8bbb5cf1cf97aacd":0.8506,"4b30e4b84a048593":0.609,"77895dd5803a0ea8":0.951,"881f810e570d4a8f":0.6838,"3b8613e39259d1e9":0.8456,"e393735c6da785d9":0.8506,"c3d78839f92b2701":0.8805,"197ab55657064f3d":0.594,"ed49c8687d7f7cb4":0.7487,"b8401f933dcdf51d":0.986,"01622928ec3497e7":0.5591,"5fe512f2d48e5b4c":0.666,"d96fc2124c15e594":0.5691,"d42de6141a76e709":0.4194,"f68d8bf7fd731652":0.4793,"89290136da176b03":0.986,"4654dad940cb95a1":0.6339,"749116bed5e38561":0.5841,"163196d3eb1195ca":0.991,"4ed47511e86c9606":0.5791,"6c30ccb5906fc730":0.599,"21d0647c245e845d":0.6589,"dc2487e040d55977":0.5591,"a35e68beb381d29a":0.624,"3dc967d9f588d915":0.8207,"0cdb0e17f29ad464":0.686,"3135f62c00e44406":0.986,"3c1691b9a8c8353a":0.7088,"4cf9cb9723c1f4f9":0.5791,"6d8d33fb2e0a5fad":0.981,"d84bfcbd85c4e9a7":0.6489,"bfa84e9bccaf123e":0.6389,"142a302815465513":0.9105,"c00869777165f028":0.7886,"9df0280819a17ae8":0.5791,"c93de8f10e73ac55":0.6389,"8fcd164546ceb2c8":0.5591,"f1159f680ac9eae2":1.0059,"e2e87ce9cc34d6ba":0.7537,"56e7d0eeff5d4136":0.966,"8db47c51711c69cb":0.609,"870d7d96a5cf2fc7":0.609,"c8bf0b256ceff9d0":0.589,"783a0c32d92feb54":0.951,"aed3e5fbaf712af1":0.8684,"8fb02f3dcc4d7230":0.8235,"bd886f5450ce442a":0.7587,"14b73293e7e08333":0.9083,"be8a7912294f46df":0.5641,"e0a777a2f2850edb":0.5092,"caee72611617458c":0.966,"dc20221aee676e76":0.7986,"9ecd87d84d7b7e9b":1.0729,"a0eb49b99e69eb3d":1.0131,"a5957583edc11f22":0.609,"1365b24a856e3623":0.981,"4183c6fb8d3ae30e":0.8085,"3d649af357d0e848":1.0408,"ad95f2b6dcc75d02":0.5691,"f3706cfde2052436":0.8834,"91af991ee672876e":0.5591,"6dbccc16e61e1d47":0.656,"bd7f584b362c0c12":1.286,"cfab2de41cf0ac46":0.7986,"519356d42b784580":0.6788,"d95bc6ba13761dfe":0.629,"c3fef87e32e79fbe":0.686,"be4c0a1a4b597a49":0.5441,"0c4b82f57c70a73b":1.0979,"59deb284edf0976a":0.686,"dc83c59e0cf4d2c0":0.8705,"81f4e6896908282a":1.0081,"eb2c90e1b7c34559":1.6516,"408ddbf2e66a95ad":1.4521,"9cdc864df3eb10a3":0.4294,"0c103b75a9e930e3":1.4122,"3a87f9c30aedb6a9":1.4371,"854c76f3bcc6c6e2":0.599,"3e9b6c0588470b18":0.5441,"dc0759bc38dc04e8":0.8385,"1ea92416bed74684":0.599,"574ea9a6b739527b":0.8435,"d72fd2fefdc9cd09":0.594,"69bc9cca1bf753c2":1.4571,"191475fa60744f89":0.5591,"962d7524b8cd44f6":1.1627,"448ffd25e6a9a2e6":0.624,"8389b7b8ed947e84":0.7786,"9d7ddac55d797fc5":1.5461,"8d4bf38f4ca58b18":0.8734,"838e7807f208eedf":0.7537,"7a99d3403a84068c":1.8612,"095532aced1e5431":0.8085,"bcaf6fbf2594d402":0.956,"6c4b5e8612d5c759":1.0159,"0ea84d7848726a14":1.497,"ef3bfc931bc62b60":0.6905,"44f6c243c0304a02":0.7836,"be6b8b1aa2ac0f92":1.256,"24c7601fdc250dea":0.8135,"dfc0328e2ef37f12":2.0208,"400e85cd9fc4cb61":0.7637,"c3c2417bb6454049":0.9233,"1bcf136b09a3afae":1.1328,"b49b5c8b4461553b":1.507,"100e3a4d9292f5d6":0.8135,"ad0d6147a254e3ac":0.8235,"8a5f2cfdb84f2752":2.6993,"1a0f11aae00e4b8a":0.7836,"8b2259e5dc741436":0.7537,"e1b4545dd23a71f7":0.8534,"46d8e460d66eb35f":0.7886,"20e50f5aae4b37cc":2.0557,"2df94c8444e26e6d":0.6838,"c3b3c3ae1e5052dc":0.5491,"423c3baf845ef169":0.8684,"c09dfaf424609a2a":0.7587,"6e02735c0a599df6":0.8185,"e50e05b22cd7a5ed":1.4471,"a800fcee2bf6e2bc":0.8435,"ea9e3fc2a194e968":1.6367,"50520d3aa67a65a8":0.6888,"87e4b6a8bbb8e96e":0.9105,"2ab3a19d5d057208":2.0358,"bd4ecf4e4a68c358":0.8085,"bf8cc31480f840d8":1.7514,"6ec5a235451d0c13":0.9632,"649beba5d1af4eae":0.8435,"df0277b17754b08a":1.7813,"6fe89bfb6b1c0722":1.0181,"689d5fba22af01f1":1.0829,"c010fc410be20e76":1.3972,"7dcab285023fb01a":0.6639,"e18f8e7f728a0702":0.7188,"f710a0e216c60957":0.9881,"dc9910328241330b":1.1378,"57393534756d7cf9":1.0729,"014ac76f5701c5dc":1.033,"1d472c370cd5e7e4":0.8934,"a87ba02a70e04348":0.7986,"9fca53d97f2ddf4e":0.8755,"b4857593ed4ca03c":0.9133,"797afabed42b202f":1.1079,"5f5a19125a220893":1.2461,"c05c333b4b6e642d":0.9411,"cc817b468b4966d1":0.9931,"a8966d5d5d0d818e":1.2027,"5937e9470c6589c5":1.4371,"dc4cc2de8d8adb28":0.8684,"a03d55e5c0e9ba6a":0.7786,"f763d33c5c5fd429":0.8734,"2b4ab8c1ebab4e23":0.7209,"6f2edfcf8ee6f374":0.609,"77cd86bef454906c":1.2311,"c71607765b90e7c8":1.3822,"244116dcb4ec59c8":1.1506,"f5a9ac2e99999b63":0.8884,"bb8a4e6a6aa73ef4":1.038,"6421dd456aa49eb2":0.9083,"f9c96d24606a8a57":1.1877,"cc8a883e8b6276fc":0.9881,"2481c036f3ee8870":0.7237,"f333dddfc9209948":1.482,"d1a4cc22f13a0cba":1.2361,"028784962c864bee":0.7537,"ed649a4b0831b196":0.691,"52426b4abeea3a46":1.1578,"b756c8da8eeda5d1":1.1378,"346b103881f945e0":1.2176,"52f8faf41b58862c":0.8684,"bf7a744724f3824f":0.9632,"c5c50b3640b17b73":2.794,"5596909fdb159264":2.4648,"406d666aa3126d2d":1.4421,"f6d58971757d6f73":1.4671,"402d2fbca187a05e":1.6616,"53505dd4202a6c66":2.5197,"77661ec1e1a0c6e7":1.6666,"4c1e3a3f27e18cd8":3.7169,"c2016148d19932a1":3.0884,"669cabc2661cb152":3.5024,"6105bf3bdd78b966":3.707,"dde1176e5af88eea":2.5995,"508d10f7e534cf9d":1.487,"7782628c28a7ac4d":2.4099,"b2b1f9b9c7363c40":2.6144,"fc87ff1c172ed01c":2.6993,"db2567ff6e70a708":2.1106,"faadf4c9b863f3af":2.3002,"db72b6325cb63bf4":2.6743,"14203d6375b9e34a":2.8439,"79a129abfd16a5c1":2.2403,"ca9ce304fa27bdaa":1.6017,"509ce9b164db34e1":3.8466,"c6555c6314fb597f":3.2231,"c58a1c645890d7a9":3.7668,"8164da9170e24a88":3.4725,"7329413fa4a8e4d3":1.8761,"092f709edfd33e66":2.9637,"217ca0934ec6015e":2.809,"508aaf71422feaf7":0.5591,"23268133c4d662a1":0.5591,"3af47880152a57d4":0.7637,"853bf3c8124e4e03":0.8285,"18e01bf787625e62":0.986,"6ca6cec4f6d47645":0.9033,"7f6dd0107164ff06":0.9532,"7a506413a5c7742d":0.991,"5f0e3e7339382c95":0.981,"d0c97d5f68401233":0.7836,"c012a7cc82bc0c73":0.7886,"cb6ba5f69ed4ab8c":0.8784,"a276ca30e08f3a47":0.7387,"23ae6f647e178bf9":1.0231,"d0daa9115064ed14":0.8983,"b2ef4205cd0ebcc2":0.7736,"2755aa4baecf1515":0.6689,"b933922e49c03605":0.966,"963156802b45e18b":0.5441,"3ca97889c86d483c":0.7387,"026d8d680a7997e9":0.7686,"30eef53d0b0becf1":0.5791,"29cc020c6acfd97b":1.7464,"48a5b01e4bc0bba5":1.8612,"6130a1b7e95ccfd2":2.5097,"aab9e0a75b52364b":2.1655,"832994fa3562870f":0.8235,"4fab45cae30d0abb":0.7936,"50ba4d28953409b4":2.37,"c869f711c1e1bdb0":2.37,"ebba2046b1fcb4da":2.87,"b7aa958277d5eca5":3.97,"0ee8349238f28aa3":3.17,"d4aee23be4141ca4":3.17,"2fa205ff72e68451":2.77,"698f9612d5fabc05":2.77,"0e2dc6496a92e6e0":1.77,"30e4556a5c3473dd":1.97,"4aedd797d64097b9":0.45,"89de55bcb2c7addd":0.47,"85e56a4f69af9eb8":2.4,"a0537ac42ea0a3c8":2.4,"d963e4ecff2e6698":2.597,"292a8c4bec0b7a71":0.749,"22b8cec73a59270f":1.837,"12a9cd8e319c0c63":1.837,"ae2111b08b48fdfb":1.837,"246270e7ea30cb6a":1.837,"91dad5df68a3bd6a":1.822,"88589a91417a237b":1.822,"156ace208a94fb68":1.822,"f18bbd912d9a4018":1.822,"91efccdc19733ec9":1.837,"dda5a0f9ee62f89a":1.837,"e0c0e8099bf2ec11":1.837,"921b7e3ba340abb1":1.837,"ae5fb1b0529ab53f":4.516,"5bda31387519e236":4.631,"5fb6197d9e34562a":4.28,"b994ef29a24d5ebc":3.935,"376ec5dee3d7f38b":1.63,"bf31fe04c828f53e":1.63,"994bd4cee621b65e":0.79,"454627339943e87f":0.79,"a70449370786331c":1.21,"0fd21890d9895ed4":1.21,"c8dd4d2aea0a0aee":2.475,"1493eb0df8202449":3.547,"b017defaa24c8178":2.17,"bcbdb97dcd974bb2":1.761,"a34b623dd95200c6":2.769,"e1b76741b602c1de":1.472,"21819133160cda5f":2.794,"c7b05110b2595efc":2.734,"31daaac996d82244":1.921,"680a53af80a665a8":2.485,"64e163e905150a2b":3.996,"68009e4555ccc335":2.27,"daa49d3a45cbffae":5.004,"cd75d33c4bc8417e":3.343,"b584a85ad9cba406":2.844,"4d7307ff6a19ad48":2.146,"029a6324ad1adf9c":2.175,"394006fd55d93db5":1.971,"5b54f722cc176e5f":2.375,"723336087a902355":2.526,"d5f9245a4a52c08f":3.004,"92f577c487179613":1.248,"e193d1e506f0ca0a":1.841,"16e25450d37031fd":2.265,"592d51d4579d641c":2.415,"d5804c6baf3c3748":3.148,"dd83ff7746870fac":2.689,"db068d1d7c3cfb6c":3.053,"3d69f5885a2e5aa8":2.954,"b3048661dbb669a7":2.689,"1ce9e14d4a00b247":2.939,"132c269a0b5f0a98":2.16,"53bcab3197b10413":3.741,"102e1865c3c285fb":2.884,"008b90190e9f545e":2.535,"a4c9fb2554f91c1e":3.388,"d3604e74112eadc0":4.231,"0c931653437dfaf4":1.976,"3c6ad7cd3fe765b1":1.911,"0dbdf95052500e0a":2.749,"7c6d0d297ee0d595":3.093,"babfa8c6cbee2e75":3.801,"34e14cf3f0766210":2.694,"db96c66be062d5fb":3.116,"d2825545becdbcf1":2.131,"6ed2569642adb512":2.704,"36ff6c96ca8bba23":3.451,"b168c0053bfb3f6c":3.436,"804a255824f77320":1.387,"15883647b93c1391":2.909,"6aca95ae1e9bcc08":2.899,"84c273702a29bb3b":2.33,"b156223b579a9fe0":3.024,"bbcbac2f0563459b":3.767,"e55cb0be9fb4976c":2.39,"f92c3f6fd33c6074":3.378,"e603b2d99df27063":2.934,"21118ebe37389d71":3.315,"ab84e43c1c316f3d":2.141,"0df2c0e88b32ffe2":3.852,"5e21708ab795e333":3.193,"e6c46b886961d9a0":2.869,"62b3471fd5b67e91":2.981,"eeb0bece254d6834":3.168,"96487a88b08ed7e2":3.029,"6f3e17289b3af692":2.841,"42c2c72bcec1616d":2.27,"06cd2f93fb62f0ae":2.796,"3d570c117cfa744b":2.729,"2c5051de51d762cd":2.27,"53ae1f25ffe82815":2.155,"2a13d4d78676ee6c":2.415,"b7a3e334642a2306":3.388,"f502344d6abf405b":3.413,"382b90d7eb31c407":3.283,"44ae6349139387f5":2.774,"eabff21d97beb4d3":2.42,"e925c7b93aa2ce60":2.111,"aed4fd8e7467b869":3.448,"5393c2caf5c77998":1.507,"c64d72ec05e82604":2.999,"541db714604a4e61":1.562,"a49444246fe099ef":2.684,"18d2cb5cfc9b244f":2.714,"64d75252b38b08c3":1.367,"7f33c0d6a15e09d8":2.946,"417ab3f8d3312e79":2.446,"c654123a632b1738":2.23,"467dcc939528231e":3.178,"908560ead6ec6c8b":2.669,"3f47b24a3325009f":2.101,"dcc1fbac2e54d571":3.946,"bc7ab2155e760c6c":3.308,"361cf4ea436e59aa":2.669,"81f0daf3e28ecb6a":2.779,"4a52c67a33ae294a":3.048,"a3b57c245994e10a":3.458,"3258352b3470ab73":2.709,"5e4ce98831096bd9":2.101,"d5ce19a7cc457349":2.934,"b6f2b2ba6c132c49":2.17,"692964d7f361e9ca":2.674,"0ccb51fb7b5975d8":2.649,"3eb688d182813c58":3.418,"243e00c40d563c1f":3.736,"8fc3cb0b7b6d3a7f":3.401,"6ccbab4ca9508b07":2.27,"4473fcd584bd8361":2.889,"3c61026f2b3d3155":1.986,"23b6d10cedc58bed":4.171,"4c0c366de2183d1e":3.193,"a49dafb0091fd1b0":2.305,"784705b1a4a2dc07":2.28,"2ebbc34d77d12401":2.649,"50a2cb51faff8745":2.949,"a945f47209074a75":2.081,"da3245476f1b1d38":3.148,"a1c284f22679cd41":2.41,"cc41f2a4c7ff6118":2.3,"7d4a56907939408e":3.163,"d937cb4e730a1daa":2.774,"0e24bf21594713d1":2.744,"9843bba307b314bc":4.021};
// __KNOWN_KEYS_END__

const audioCache = new Map(); // key -> HTMLAudioElement
const missingKeys = new Set();
let activeAudio = null;
let activeCancel = null;
let unlockShown = false;
let unlockBannerEl = null;
let pendingRetry = null;

function isSilentPref() {
  try {
    const raw = localStorage.getItem('liplab.r5.prefs.v1');
    if (!raw) return false;
    const p = JSON.parse(raw);
    return !!p?.silent;
  } catch {
    return false;
  }
}

function preferredExt() {
  try {
    const a = document.createElement('audio');
    // 사파리 포함 대부분 브라우저에서 m4a(AAC) 우선
    if (a.canPlayType('audio/mp4; codecs="mp4a.40.2"') || a.canPlayType('audio/mp4')) return 'm4a';
    if (a.canPlayType('audio/ogg; codecs="opus"') || a.canPlayType('audio/ogg')) return 'ogg';
  } catch { /* ignore */ }
  return 'm4a';
}

function urlFor(key, ext = preferredExt()) {
  return `${TTS_BASE}/${key}.${ext}`;
}

// 앱(Capacitor) 안: 화면 묶음이 기기 안 주소(http(s)://localhost)에서 열리므로 <audio src="/dev-tts/…"> 는 그대로 두면 404.
// 앱의 fetch(native/boot.js)는 /dev-tts 를 저장본(없으면 처음 쓸 때 받기)으로 답하니, 그 응답을 blob 주소로 바꿔 넣는다.
const inApp = () => { try { return !!window.Capacitor?.isNativePlatform?.(); } catch { return false; } };
const appSrcCache = new Map();
let playSeq = 0;
function appSrc(key, ext) {
  const ck = `${key}.${ext}`;
  if (!appSrcCache.has(ck)) {
    appSrcCache.set(ck, fetch(urlFor(key, ext))
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => (b && b.size ? URL.createObjectURL(b) : null))
      .catch(() => null));
  }
  return appSrcCache.get(ck);
}
/** 앱 안에서는 재생 전에 소리 주소를 준비한다. 못 받으면 원래 주소를 넣어 error → ogg → 기계 음성 순서로 넘어가게 둔다 */
function readySrc(key, ext) {
  if (!inApp()) return Promise.resolve();
  const el = getOrCreateAudio(key, ext);
  if (el.dataset.src) return Promise.resolve();
  return appSrc(key, ext).then((u) => { if (!el.dataset.src) { el.dataset.src = u ? 'blob' : 'missing'; el.src = u || urlFor(key, ext); } });
}

function getOrCreateAudio(key, ext = preferredExt()) {
  const cacheKey = `${key}.${ext}`;
  let el = audioCache.get(cacheKey);
  if (!el) {
    el = document.createElement('audio');
    el.preload = 'auto';
    el.playsInline = true;
    el.hidden = true;
    el.dataset.liplabTts = key;
    if (!inApp()) el.src = urlFor(key, ext);
    if (document.body) document.body.appendChild(el);
    audioCache.set(cacheKey, el);
  }
  return el;
}

function setRatePreservePitch(audio, rate) {
  const r = Math.max(0.5, Math.min(2.0, Number(rate) || 1));
  try {
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = true;
    if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
  } catch { /* ignore */ }
  audio.playbackRate = r;
  return r;
}

function removeUnlockBanner() {
  if (unlockBannerEl) {
    unlockBannerEl.remove();
    unlockBannerEl = null;
  }
}

function showUnlockPrompt(retryFn) {
  pendingRetry = retryFn;
  if (unlockShown || typeof document === 'undefined' || !document.body) return;
  unlockShown = true;

  if (!document.getElementById('liplab-tts-unlock-style')) {
    const st = document.createElement('style');
    st.id = 'liplab-tts-unlock-style';
    st.textContent = `
      .liplab-tts-unlock{
        position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;
        display:inline-flex;align-items:center;gap:10px;padding:12px 20px;border-radius:999px;
        border:1px solid rgba(16,24,40,.12);background:#101828;color:#fff;
        font:700 15px/1.2 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;
        box-shadow:0 16px 40px -12px rgba(16,24,40,.35);cursor:pointer;
      }
      .liplab-tts-unlock:hover{background:#1D2939;}
      .liplab-tts-unlock__dot{width:8px;height:8px;border-radius:999px;background:#60A5FA;}
    `;
    document.head.appendChild(st);
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'liplab-tts-unlock';
  btn.setAttribute('aria-label', '소리 켜기');
  btn.innerHTML = '<span class="liplab-tts-unlock__dot" aria-hidden="true"></span><span>소리 켜기</span>';
  btn.addEventListener('click', () => {
    removeUnlockBanner();
    const fn = pendingRetry;
    pendingRetry = null;
    fn?.();
  });
  document.body.appendChild(btn);
  unlockBannerEl = btn;
}

function pickBestKoreanVoice() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices?.() || [];
  const ko = voices.filter((v) => /^ko/i.test(v.lang || ''));
  if (!ko.length) return null;
  // 자연스러운 한국어 음성 우선 선택
  const score = (v) => {
    const n = `${v.name || ''} ${v.voiceURI || ''}`.toLowerCase();
    let s = 0;
    if (/natural|online|neural|google|siri|premium|enhanced/.test(n)) s += 10;
    if (/sunhi|injoon|seo-?hyeon|yuna|sora/.test(n)) s += 5;
    if (v.localService === false) s += 2;
    return s;
  };
  return [...ko].sort((a, b) => score(b) - score(a))[0];
}

function speakSynth(text, { rate = 1, volume = 1, onStart, onEnd } = {}) {
  return new Promise((resolve) => {
    const estDur = Math.max(0.6, (text.length * 0.16) / (Number(rate) || 1));
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      onEnd?.();
      resolve({ duration: estDur, played: false, source: 'silent', key: keyOf(text) });
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      u.rate = Math.max(0.5, Math.min(1.6, Number(rate) || 1));
      u.volume = volume;
      const v = pickBestKoreanVoice();
      if (v) u.voice = v;
      let done = false;
      const t0 = performance.now();
      const finish = (played) => {
        if (done) return;
        done = true;
        if (activeCancel === cancel) activeCancel = null;
        const dur = played ? Math.max(0.3, (performance.now() - t0) / 1000) : estDur;
        onEnd?.();
        resolve({ duration: dur, played, source: 'synth', key: keyOf(text) });
      };
      const cancel = () => {
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
        finish(false);
      };
      activeCancel = cancel;
      u.onstart = () => onStart?.(estDur);
      u.onend = () => finish(true);
      u.onerror = () => finish(false);
      window.speechSynthesis.speak(u);
    } catch {
      onEnd?.();
      resolve({ duration: estDur, played: false, source: 'silent', key: keyOf(text) });
    }
  });
}


/* ───────── 음원이 없는 문장: 제품 빌드는 브라우저 기본 음성을 쓰지 않는다 ─────────
   순서: 사전 음원(/dev-tts) → 서버 실시간 생성(POST /api/v1/tts, 로그인 필요, 서버가 디스크 캐시) → 글자 말풍선.
   브라우저 기본 음성(speechSynthesis)은 개발 서버(vite dev)나 주소에 ?tts=synth 가 있을 때만 쓴다. */
const synthAllowed = () => {
  try { if (import.meta.env?.DEV) return true; } catch { /* 묶음 밖 */ }
  try { return new URLSearchParams(location.search).get('tts') === 'synth'; } catch { return false; }
};
export const LIVE_MAX_CHARS = 200;
const liveCache = new Map(); // key -> Promise<blob URL | null>
const MISSING_LOG = 'liplab.tts.missing.v1';

/** 빠진 문장 기록(개발자가 음원을 채우도록). 문장 원문은 이 기기 안에만 남고 최근 50개만 둔다 */
function recordMissing(text, why) {
  try { console.warn('[tts] 음원 없음:', keyOf(text), why); } catch { /* ignore */ }
  try {
    const list = JSON.parse(localStorage.getItem(MISSING_LOG) || '[]');
    if (!list.some((x) => x.k === keyOf(text))) { list.push({ k: keyOf(text), t: text.slice(0, 120), at: Date.now(), why }); }
    localStorage.setItem(MISSING_LOG, JSON.stringify(list.slice(-50)));
  } catch { /* ignore */ }
}

/** 글자 말풍선: 소리를 못 내는 문장을 잠깐 글로 보여 준다(맞다·틀리다 말 없음) */
let bubbleEl = null; let bubbleTimer = 0;
function showTextBubble(text) {
  if (typeof document === 'undefined' || !document.body) return;
  if (!document.getElementById('liplab-tts-bubble-style')) {
    const st = document.createElement('style'); st.id = 'liplab-tts-bubble-style';
    st.textContent = '.liplab-tts-bubble{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:9998;max-width:min(560px,calc(100vw - 40px));padding:14px 20px;border-radius:16px;background:var(--n-notice,#101828);color:var(--n-ink-on,#fff);font:700 var(--n-fs-body,19px)/1.5 Pretendard,"Malgun Gothic",sans-serif;text-align:center}';
    document.head.appendChild(st);
  }
  bubbleEl?.remove(); clearTimeout(bubbleTimer);
  bubbleEl = document.createElement('div'); bubbleEl.className = 'liplab-tts-bubble'; bubbleEl.setAttribute('role', 'status');
  bubbleEl.textContent = text; document.body.appendChild(bubbleEl);
  bubbleTimer = setTimeout(() => { bubbleEl?.remove(); bubbleEl = null; }, Math.min(8000, 2500 + text.length * 120));
}

/** 서버 실시간 생성. 성공하면 blob 주소, 아니면 null(로그인 안 함·한도·서버 꺼짐 등). 같은 문장은 이 기기에서 한 번만 받는다 */
function liveSrc(text) {
  const key = keyOf(text);
  if (!key || text.length > LIVE_MAX_CHARS || typeof fetch === 'undefined' || location.protocol === 'file:') return Promise.resolve(null);
  if (!liveCache.has(key)) {
    liveCache.set(key, (async () => {
      const headers = { 'Content-Type': 'application/json' };
      try {
        const m = await import('./auth-client.js');
        let snap = m.default.getCachedSession(); if (snap.authenticated && !snap.csrfToken) snap = await m.default.getSession({ force: true });
        if (snap.csrfToken) headers['X-CSRF-Token'] = snap.csrfToken;
      } catch { /* 세션 없이 시도 → 서버가 401 */ }
      const r = await fetch('/api/v1/tts', { method: 'POST', headers, body: JSON.stringify({ text }), credentials: 'same-origin' });
      if (!r.ok) return null;
      const b = await r.blob();
      return b.size ? URL.createObjectURL(b) : null;
    })().catch(() => null).then((u) => { if (!u) liveCache.delete(key); return u; }));
  }
  return liveCache.get(key);
}

/** 사전 음원이 없을 때 부른다. 실시간 → (개발일 때만) 기계 음성 → 글자 말풍선 */
async function fallbackVoice(text, { rate = 1, volume = 1, onStart, onEnd, seq } = {}) {
  const url = await liveSrc(text);
  if (url && (seq === undefined || seq === playSeq)) {
    return new Promise((resolve) => {
      const audio = new Audio(url); audio.playsInline = true; audio.volume = volume; setRatePreservePitch(audio, rate);
      activeAudio = audio;
      let done = false;
      const finish = (played, why) => { if (done) return; done = true; if (activeAudio === audio) activeAudio = null; if (activeCancel === cancel) activeCancel = null; onEnd?.(); resolve({ duration: Number.isFinite(audio.duration) ? audio.duration : 0, played, source: 'live', key: keyOf(text), why }); };
      const cancel = () => { try { audio.pause(); } catch { /* ignore */ } finish(false); };
      activeCancel = cancel;
      audio.addEventListener('ended', () => finish(true)); audio.addEventListener('error', () => { liveCache.delete(keyOf(text)); finish(false, 'error'); });
      audio.play().then(() => onStart?.(Number.isFinite(audio.duration) ? audio.duration : 0, audio)).catch(() => finish(false, 'blocked'));
    });
  }
  if (synthAllowed()) return speakSynth(text, { rate, volume, onStart, onEnd });
  recordMissing(text, url === null ? 'no-live' : 'stopped');
  showTextBubble(text);
  onEnd?.();
  return { duration: Math.max(0.6, text.length * 0.16), played: false, source: 'text', key: keyOf(text) };
}

export function has(text) {
  const key = keyOf(text);
  if (!key || missingKeys.has(key)) return false;
  return Object.prototype.hasOwnProperty.call(KNOWN_KEYS, key);
}

export function getKnownDuration(text) {
  const key = keyOf(text);
  return key && KNOWN_KEYS[key] ? Number(KNOWN_KEYS[key]) : 0;
}

/** 3D 입모양(buildMouthTrack) 길이를 실제 음원 길이에 맞추기 위한 배속 계산 */
export function syncSpeed(trackDuration, audioDuration, rate = 1) {
  const td = Number(trackDuration) || 0;
  const ad = Number(audioDuration) || 0;
  const r = Number(rate) || 1;
  if (td <= 0 || ad <= 0) return r;
  return Math.max(0.35, Math.min(2.5, (td / ad) * r));
}

export function stop() {
  playSeq += 1; // 준비 중이던 소리도 시작하지 않게
  if (activeCancel) {
    const fn = activeCancel;
    activeCancel = null;
    fn();
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch { /* ignore */ }
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}

export function preload(list = []) {
  if (typeof document === 'undefined' || location.protocol === 'file:') return;
  const ext = preferredExt();
  for (const item of list) {
    const text = typeof item === 'string' ? item : item?.text;
    const key = keyOf(text);
    if (!key || !has(text)) continue;
    if (inApp()) { readySrc(key, ext); continue; }
    const audio = getOrCreateAudio(key, ext);
    if (audio.readyState === 0) {
      try { audio.load(); } catch { /* ignore */ }
    }
  }
}

export function say(text, opts = {}) {
  const clean = cleanText(text);
  const { rate = 1, force = false, onDuration } = opts || {};
  const volume = Math.max(0, Math.min(1, opts?.volume ?? 1)); // 소리 체크처럼 크기를 바꿔 들려줄 때만 준다
  const _onStart = opts?.onStart;
  const _onEnd = opts?.onEnd;
  const onStart = (dur, a) => {
    try { window.dispatchEvent(new CustomEvent('liplab:tts-start', { detail: { duration: dur || 0, rate } })); } catch { /* ignore */ }
    return _onStart?.(dur, a);
  };
  const onEnd = (r) => {
    try { window.dispatchEvent(new CustomEvent('liplab:tts-end')); } catch { /* ignore */ }
    return _onEnd?.(r);
  };
  stop();
  if (!clean) {
    return Promise.resolve({ duration: 0, played: false, source: 'silent', key: '' });
  }
  if (!force && isSilentPref()) {
    const known = getKnownDuration(clean) || Math.max(0.6, clean.length * 0.16);
    onDuration?.(known);
    return Promise.resolve({ duration: known, played: false, source: 'silent', key: keyOf(clean) });
  }

  const key = keyOf(clean);
  const canUseFile = typeof document !== 'undefined' && location.protocol !== 'file:' && has(clean);

  if (!canUseFile) {
    return fallbackVoice(clean, { rate, volume, onStart, onEnd, seq: playSeq });
  }

  const ext = preferredExt();
  const knownDur = getKnownDuration(clean);
  if (knownDur > 0) onDuration?.(knownDur);

  const mySeq = playSeq;
  const playWithExt = (tryExt) => readySrc(key, tryExt).then(() => (mySeq === playSeq ? playFile(tryExt) : { duration: 0, played: false, source: 'file', key }));
  const playFile = (tryExt) => new Promise((resolve) => {
    const audio = getOrCreateAudio(key, tryExt);
    activeAudio = audio;
    const appliedRate = setRatePreservePitch(audio, rate);
    audio.volume = volume;
    try { audio.currentTime = 0; } catch { /* ignore */ }

    let settled = false;
    const cleanupListeners = () => {
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onErr);
    };
    const finish = (result) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      if (activeAudio === audio) activeAudio = null;
      if (activeCancel === cancel) activeCancel = null;
      onEnd?.(result);
      resolve(result);
    };
    const cancel = () => {
      try { audio.pause(); audio.currentTime = 0; } catch { /* ignore */ }
      const dur = (Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : knownDur;
      finish({ duration: dur || 0, played: false, source: 'file', key, audio });
    };
    activeCancel = cancel;

    const onMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        KNOWN_KEYS[key] = Number(audio.duration.toFixed(3));
        onDuration?.(audio.duration);
      }
    };
    const onEnded = () => {
      const dur = (Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : knownDur;
      finish({ duration: dur || 0, played: true, source: 'file', key, audio });
    };
    const onErr = () => {
      cleanupListeners();
      if (activeAudio === audio) activeAudio = null;
      if (activeCancel === cancel) activeCancel = null;
      if (tryExt === 'm4a') {
        playWithExt('ogg').then(resolve);
      } else {
        missingKeys.add(key);
        fallbackVoice(clean, { rate: appliedRate, volume, onStart, onEnd, seq: mySeq }).then(resolve);
      }
    };

    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onErr);

    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      onDuration?.(audio.duration);
    }

    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        removeUnlockBanner();
        const dur = (Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : knownDur;
        onStart?.(dur || 0, audio);
      }).catch((err) => {
        if (settled) return;
        const name = err?.name || '';
        if (name === 'NotAllowedError') {
          showUnlockPrompt(() => { say(clean, opts); });
          finish({ duration: knownDur || 0, played: false, blocked: true, source: 'file', key, audio });
        } else if (name === 'AbortError') {
          finish({ duration: knownDur || 0, played: false, source: 'file', key, audio });
        } else {
          onErr();
        }
      });
    } else {
      onStart?.(knownDur || 0, audio);
    }
  });

  return playWithExt(ext);
}

// 전역 노출: window.liplabSay (+ liplabStop, liplabPreload)
if (typeof window !== 'undefined') {
  const api = Object.assign(
    (text, opts) => say(text, opts),
    { say, stop, preload, has, keyOf, getKnownDuration, syncSpeed },
  );
  window.liplabSay = api;
  window.liplabStop = stop;
  window.liplabPreload = preload;
}
