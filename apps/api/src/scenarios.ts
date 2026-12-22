import { rows, sql } from "../../../packages/database";

// Editorial practice pairings (10 Codex baseline + 40 Phase 9.8C thematic expansions).
// No source-authenticated official examination claim.
export const scenarios = [
  {
    "topic": "Books and reading",
    "ids": [
      "f05ad3f816b32b3e7e003c81f02865598a6369685b381af48200f4a67d1834ea",
      "8b582720ad5df0f1a8a56364bdf856e62f25c7bdceb0c1ecd7ab3f2fbf501c0d",
      "c36b450be943eb75c848881e6bc005f6f3227b4827a9f6023e7c2872f276f149"
    ]
  },
  {
    "topic": "Live music",
    "ids": [
      "15a304244399e9a6216e7e0f59d241c9a49d1e1ce9dc9a5f3fd68d478dd8cb12",
      "c17ad5cc3f57568144d143d79543ba08e1daa2a60f19da04321320871bec9fa8",
      "533e555d0ac22a9716debe99578f88f548af3feead41831fce23e9c9344491f5"
    ]
  },
  {
    "topic": "Air travel",
    "ids": [
      "f7131731b81578f3334c88bf984af2a54cb71d2f1809641abdf1503e5822cb49",
      "84a0ad6533912d8ee585b56e29b787d11ee09a6c07a1e41cbb5ef0dd4cedb021",
      "c59410ed4c855ac3f77a41403640bd79ed2ed775057b7623a5c40e04a92d6a2e"
    ]
  },
  {
    "topic": "Architecture and heritage",
    "ids": [
      "4ffee0c73d528b89c26382edfb46d7ed27d5b145395adcf8801cf080ec278955",
      "49e0e5f474152fcd50b099d771a851e950ffda0a7ec66dbf55c4bcaf296123df",
      "fe2050680721ce026149db942210019f675c9cc0348ea1e1b987a79f4706ab12"
    ]
  },
  {
    "topic": "Finding quiet in cities",
    "ids": [
      "4935b242490890e1afe6d4ba283e459985d3b666439e2a071d3cd14b3bb7227d",
      "7cc51a14ef690d2321d9e5413885ae615324b9a98900fc489c1458524398b657",
      "6de0ee819a73e45ab5cfc3b2062d7b7afeb19dfe294c17fbf3fcd9d4f8a1002a"
    ]
  },
  {
    "topic": "Building friendships",
    "ids": [
      "5d92d69f538b82f35684dc8ef2b5bc4d7dc2a329bf3d0b9e47a545e535600118",
      "5b0d8895dacdd3cb4ce1d33ae610abdb248d03e708e48877ec05f7fa4f754588",
      "e5a1c382b1714c865bf53b54f81957339e0d1603ded3418082b070a500c34963"
    ]
  },
  {
    "topic": "Childhood games",
    "ids": [
      "4e1599afe54b97a95f3e2aa2ac08adfae2b4253ffff1ec44d1272e67944bde5c",
      "45fda7958425f1ae48091984f9d9ac578ef22d57bd40f4cba15edecbdc028f57",
      "ca0e5e80346acf4c7cc5467c895ac23c5e035b10bed162355bc6e96708868747"
    ]
  },
  {
    "topic": "Clothing and identity",
    "ids": [
      "ca9b62a281b531c16da2f35b0016278c73bc5d006387132b606fccbbf76acf63",
      "31f06ce9d981ce6888f06b76d0eae32efc16f4200ffa4d03f3ae78c6bbfc6f33",
      "78ff05898b8fc8cf3a66cfa5074886d849e6187cc77af780273bd72bf5393458"
    ]
  },
  {
    "topic": "Markets and shopping",
    "ids": [
      "629179785fddf3da4d0797808fb6ddfa252846d7e300347bd0ee752f520d0bad",
      "56dc7c9367bfe13002847d60710d42ecef31a2473f8cd699956327d81a2fc7ae",
      "db675b78bf76398ab65473bf92662958b186edfe75e583ee9a424445dbede321"
    ]
  },
  {
    "topic": "Public parks",
    "ids": [
      "c5fc4abfc6ff18235761ef7fe38a738664f91e599fa9a87cf08b562c2711ba7b",
      "4b4a271ed932a05e83f6f7f315dcfbe8eea8da7764ecabe179234e9eafd8ab3b",
      "acf6c5e75c8a1a807d05138bc840ebea64f2deea7cf56bca66ea3a6bebd0478e"
    ]
  },
  {
    "topic": "Learning and improving skills",
    "ids": [
      "f88c0f2bd85bc00cceb2ca5d632263880c86adb3b1648965e20ab0dcdc2128ba",
      "2574d368018632747e558e7e37a99b156fe99c35d4ff4f5e729cf856ad99f065",
      "31cae33beac962ef3738bb83f1cef2dd78b998aaee0baa9c596e6aeed04267ac"
    ]
  },
  {
    "topic": "Public phone etiquette",
    "ids": [
      "c4a3c260d00b11857c6e42af70c25110f18dc4e0587448eb988b78a0b495c034",
      "3c5f649e775d1f553346675d5e0b8d92fdb2809268a657277222bd059376cb75",
      "b7545e6e8d4f77729172a614ad552ca4263ab3606a8c47aa7277c0fdc4596fdb"
    ]
  },
  {
    "topic": "Honesty and trust among friends",
    "ids": [
      "e540337b9821627cf60191443355fd1c6b7e015bc1858fb8cc54690d405594df",
      "de8eabb5a362d334888922d093a36a1ad13fad3850b6462470a1edf7a34ed3d5",
      "c0ae3ee435da63f200d66e2359962b8073c88f176f4fb7b3c39e795a91ede6fa"
    ]
  },
  {
    "topic": "Speaking a foreign language",
    "ids": [
      "1932fec52ffbc64a1ca48cea60e0e098e21205e362c7bf6aefb8dbcc04a3cd8a",
      "067d86f05506f6529d5c3b70034cdc45e3404329ab9baef8ceda1448dc9926b8",
      "034688a2a2c4fcda42e1a7f150a24199297e26e574f4a2093d3830cf45bdfa69"
    ]
  },
  {
    "topic": "Social media and public figures",
    "ids": [
      "796411b3ab6fa55f7459cdc111740d7765d515bdd20dd500a86a19761350b4b1",
      "09c222f6eb5f922f6b363ed069c6efc6a4e188c22b1050e8182d14f23abf9990",
      "2c48170a1be0bbbfd207d922904d161284f993b21a4812f0c37313d2a66b8260"
    ]
  },
  {
    "topic": "Changing opinions",
    "ids": [
      "4c3f96e7917099559815f0373437fe7f67a1ea8861d9c908b1b441177b89208b",
      "0d8d8fb0a027d5b6a91cb548b97b8bf458603489a0a27a14f9cc6147dffb1a42",
      "c8ef086626defd6015968869bea1ed07bbd858a03bd93f35b86ed13ae104f4bc"
    ]
  },
  {
    "topic": "Reconnecting with old friends",
    "ids": [
      "c07b54328c79021acedbdada34f64f130e31c5efa1963a2fdd95e9f3e491b8a2",
      "133d1bff4ed6d7dcfad4f8bc84b674b11e89cf46301f529f6a076886d9163fd2",
      "370cba32cff831a8fb186dcce4df24a23dc568ec0052b906c735c64ac86fbb62"
    ]
  },
  {
    "topic": "Wild animals and nature",
    "ids": [
      "890baee203b7bf1a4eea98aa658b9d0deed695bfa7bb4479e06d6c3b2994ca36",
      "155b521ed6f32203ea4e14ca6d5dc0ecbf7ef29eb5506bf85686a76b73977085",
      "621504bb8b01df41f78748bfec40abaf122f83d2611267acbadb5e8cb8a34ad6"
    ]
  },
  {
    "topic": "Event planning and organization",
    "ids": [
      "f9e698ad4f9830d1dacb426428fcade0a9207f3b657dbb55d6f7d07c179b41db",
      "184a0b4cc345056971e2f2c13006f4ab47dfbc1b7250979ea42450e86ab3d60b",
      "95a926bc188ca2f2005557796fcd09f91bbdf530b970639d14111d606493009b"
    ]
  },
  {
    "topic": "Engaging conversations",
    "ids": [
      "1d3bc116f6cfed070cd65d0c7adae58719680b19993296e69ebbe72bbaea858a",
      "1f8c7e6d29196ba6ef2b0ff5dc244dd41a426f5027b8100883bf551ff619cb0f",
      "e6dc0570753b71efdebcecb91bc6c96b59391d76445ba9e86df5ffd7ddee8c1b"
    ]
  },
  {
    "topic": "Tall buildings and urban skylines",
    "ids": [
      "140d842675f92a720ef1cbe042410ddad5105c67866806233d4b0bc2ce64a18e",
      "33b9cf50868b438a5ee535ef34d728a575ef41378e42f73d881f5ce197f2924f",
      "2d33aa3a4167e7d5e22e449dd1ea21c57884b351610cdd4bfa26c4fa2d2a61e2"
    ]
  },
  {
    "topic": "Everyday technology products",
    "ids": [
      "036d06ad7f80d99e5c5fb9b0e7560d3cb2dc1eb5435d94ffafe56d641a5a7406",
      "3ee433474f596bc689a16081ff9ed3b9791f5bf83676e2ddf6deadaeb2d56440",
      "86b923d0bb36a4115fef8739e8bcd0895d98768c607ab0b324656f551dbd3e3b"
    ]
  },
  {
    "topic": "School and workplace uniforms",
    "ids": [
      "277d6ee2ec57116d712c53607406b919cf2d6e920321a7fc0fbb79b57017af91",
      "3f68358bcb97d9b52c57924cc62b4a74dc4dac6aad5399ccfe40b847e0762a4d",
      "efd6d14d3164410f4abf5783ffe6345d943b5ab41facf6fcb015baede27e68b4"
    ]
  },
  {
    "topic": "Environmental protection",
    "ids": [
      "b168a89c01ba7d3fe3145317b29765b52506423d771c21d3e495b3e405453f6e",
      "46e7d2fa59564827e565c940ce53e796d50957e0bc7fe017d8a2e64e49a04cd4",
      "f1cad4fb1c8e20f1e43092f41de48fc8465c926fa50be4407f1fc8e8c496ce82"
    ]
  },
  {
    "topic": "Ideal homes and housing",
    "ids": [
      "4c91d17b42007724737b3437dd8c1b1b44a0f84702013d072ee1151df638597b",
      "4cdccab05bac0782cf6d949da854b8e351c9123691918e81255bd4a664b76c3d",
      "8b335b26b3f77ca2a70a30208f6aee99c13b5523d25b1816fa0bbab9309ff4e7"
    ]
  },
  {
    "topic": "Popular food and local products",
    "ids": [
      "05d5ed46a17beb78ebd7c6245466d17b2cc14ea8127f9ad6d2debf074f6d9236",
      "600bfa61b7cb6f42384703d8e2b58862a07e92b62c404b095331e7d63c568bf3",
      "f56ab69f09eb8f7144224dfd0ee7ccb836bea2b603327603445006096723f388"
    ]
  },
  {
    "topic": "Children's behaviour in public",
    "ids": [
      "364c495bc162f42970144abe950ffbc99aa2366dfd9f550f2c44298d30849db0",
      "6d8a35760307465d3523959d9a8b4491bf79b015d6b4aa1c19affda367ca961a",
      "c2ec695ed7eb90ece81a85c1956e31eb4df1842c8fd40ee18932177242737760"
    ]
  },
  {
    "topic": "Family pride and relationships",
    "ids": [
      "e39f0d24f3e981c9ed051fb29d9e85c08729eedbf6253f4481220d0b6db6be8a",
      "8dbd2859d3fef29642db8d12433b6e9b8062ecca38b29732c7df3c759840493b",
      "a4fdfecd1623cecfb452f46ba1bbf9ad4c5063b23c8f90423a0811a6563eecfe"
    ]
  },
  {
    "topic": "Happy family life",
    "ids": [
      "a4b925148dcac9711b385b7ef34dd0ef5ac97342f0ded85fda80b1d5aae7ac70",
      "9b8af42a348e0248a3f3ad9a10f300afd427624ae392cd5fc88e3805854aa8c7",
      "928aa224622cc4b97ed3e435494b24f4d8f3f77e7362841632da83ba72d5709c"
    ]
  },
  {
    "topic": "Sleep and staying awake",
    "ids": [
      "569c00fcaa28b530eef1462764ddfe50e95a0f5f129f59d6cc98cca9cfbffd3c",
      "a6289c3577a9925ed1c5b9a3d72122f3d5dac9241207f6c05f23d90df52d3315",
      "b71e093806d730c30e3cd1710e2d38abb2e3ec1a29c2a467f5bcad0b9d354a89"
    ]
  },
  {
    "topic": "First day of school",
    "ids": [
      "e9b737989c858981b41451736cb4a22cc0ddc8914b0478c918fb6fcf2575d85c",
      "a8d11d040f4768a507eeab96ca1e611f61936089f28d154601d7f3ca8870193e",
      "f2ff471d981e51f4bcaf01fd9602830381391ff6e1834db2ef77ede7d84ef107"
    ]
  },
  {
    "topic": "Famous athletes and sport",
    "ids": [
      "cc1dd837795bbf88449458a5e757f4612366e31df3ad9921d1d8e47b8f425584",
      "f268f110860cf9102aea647c60cc044a0b39b5829f2241c1e561dd581c86cd4b",
      "83e5f36379961a647237da88871b044536a353fead7b85dd79e79c1a50644fe6"
    ]
  },
  {
    "topic": "International news and media",
    "ids": [
      "faabf1ba623d2de4e82d799ae1d75bda4032d4f01742df6228913cf32d47f740",
      "f46ae020ffe1fe097f2eb15379a5b9ad26dc3b6067e7c3c77a79979413c0169f",
      "5f4cc87d64a696fd6c98f3d8038e7166e4c5ccd99de5fa74cbc7a644799178ba"
    ]
  },
  {
    "topic": "Waiting in line and patience",
    "ids": [
      "87dbccf5a9bbe4feef1eabdd095231782de8d840e30e3cf51b588e79ec7ef76b",
      "f74f682c37c0e4c1da05202bfffb28055d75ea3ce9f425885956ba8781cf8643",
      "480700b1815fa5fdffd2def66cea9926b10c72cbbdc0bf12833359b275d50cd8"
    ]
  },
  {
    "topic": "Improving local communities",
    "ids": [
      "f29ba50a313d22a2f13eeb6f643ed055c2d419d14e0bd9e8a3fc1dd006c486d1",
      "fc85abc471b619ac5fba6274b6dc5c1f98a0a9ca77a7f343dbb42e23181be786",
      "b66b00b3e61828e5d259a868022adc87d694925efa2dbbc33d2bcb725078f784"
    ]
  },
  {
    "topic": "Ambitions and life goals",
    "ids": [
      "482c7139d9f0bd8be169f09af0fb79454ae310bd2b3edba3ab4b47cc7e7583ca",
      "04fe407fa18301b2f08a239023041de00ec03c4230e9d5717929cadf3fa46362",
      "53473780f98edb9aa8ca867f2c7a2dfae391d7c25a9ac5b534d7d8256174455c"
    ]
  },
  {
    "topic": "Making difficult decisions",
    "ids": [
      "cdc68b9defbb369564c8a9137143938e8a4b3fa17d66ed6b895b56612e551da2",
      "8fa3265e639f924627f8dbd87801163e1b22341113a621feada926b2b1801365",
      "57097692ffaf68ac689aed9e4e4be07a58253c25bc1578dbdd335915b3c41b56"
    ]
  },
  {
    "topic": "Morning routines and waking early",
    "ids": [
      "2467ab6ca0e8a7b1a28ab7e963e19944f691c82fd126ff079a2982f7d93cdf17",
      "485f4b33a53b8e41ca50f6e37c928699a051d936689c57993ed8249531c3b4ba",
      "7c0881b4ea46b5c3ab58ae4684621babe163eb8ebbc04bf8ec2684194727dde6"
    ]
  },
  {
    "topic": "Customer service experiences",
    "ids": [
      "cca08a9682f4a36b8070dd22d300e2ea5817f2b3d5a8ed74a44621f8f4f90f7e",
      "65215e29da06ca4f2c11efe51df135c129213a8730a0e357f262dd4f48500888",
      "f276eeb90f89d769fa92ffc057f4cb6e140ed2d2b4490df0c33959c6d6c5dd41"
    ]
  },
  {
    "topic": "Reading and writing spaces",
    "ids": [
      "6b9cc5c35adb24ba7119e2d71dee57927f664c48f2cccf5b72234efb82099e0e",
      "43609310565fc757110520d677b0aa8b3407d36a3d5d9606896743ddbe70b974",
      "8dba7496ac371d3b755192fa364e719cbabdabf83a9b97badb3dec895569883c"
    ]
  },
  {
    "topic": "Family city trips",
    "ids": [
      "7493818a0f8af73a2be5bd222616de318e351455b826e9f5dc94c09fd6dac380",
      "b8851f0cdd4bd9f58f6332993ba9e32c6804094266a5b9584d2f83de749707bd",
      "80e1b9e6c19a266277b4e29703a4a1d428c967ce9caea9c6e59e7a179444fb4e"
    ]
  },
  {
    "topic": "Intergenerational learning",
    "ids": [
      "f0a12943b9754d9ab969c6b35791baeec848f805bface67dacd4fe010ac7c739",
      "b7081ed16175ef0612d9cfa24c32f3dff02d39fc93b6a483e0b62b0257a2b2fb",
      "28506ffa672bbdb940aa54247325663bbda46ea69b7bd29ea1e1b429f239796d"
    ]
  },
  {
    "topic": "Crowded urban places",
    "ids": [
      "0e11c3524c9842c17583591cf32577e8d513189dcb318689802eeda55085bd51",
      "ac39ae2c3b4844fa6b537504c1ec8f927d633ea2928609184d15792825aa0f6f",
      "810e054f01e940439fd0b77f0f76bf5ec89661567b580c7c28edd814030a48f8"
    ]
  },
  {
    "topic": "Competitions and contests",
    "ids": [
      "462a2cff9bff73702232a9567762c697ae6f73fa0809c022481503188fa39781",
      "87ad3df8febeaddddb624cb8ea5274cc1e8aef35e7a2c7863ab0b21978e18cfc",
      "ab960d18cd863f94b50b83eb4a677426ffe1ce8802b43512b2990845c35d5d16"
    ]
  },
  {
    "topic": "Teamwork and collaboration",
    "ids": [
      "c901f21aca1c8cc390c45cb0df81706109b256c1b565519c12f25623d54a2e4f",
      "74dc94b518c345550af40b734793cc1bd29086cd2015fe60a2de99d54773e1a6",
      "269459ead2a6e177995d5fa5f4f894fd4e917a6e9d9c837f0771628d19d2b18c"
    ]
  },
  {
    "topic": "Apologizing and politeness",
    "ids": [
      "6fa8ab649b9b21f837b520ec2d3c223874470385ab4af67dae5ad91dd73a12cd",
      "3f53a404f66bafe872ad8cdcbe0af5b4b25a654da60e09e833749070fb4cfad1",
      "d71682e4933d20f52a87d9ef18949171e0a10425b9ca0b808de9f65dd0378da5"
    ]
  },
  {
    "topic": "Giving and receiving gifts",
    "ids": [
      "1def1c7886a02c573b5013a603f8d8d58902665d00dc38b9cf6cf09fd0d3e044",
      "a19439a3441b3e64c2bd87e4bed97f1cf1021c4ccc68736415604d2874dcae41",
      "9ad22a490c374b28dc213b54c66e60ca1c0f1d6981da78548d0f448b8523711d"
    ]
  },
  {
    "topic": "Films and cinema",
    "ids": [
      "ce7a0828f27e89e9fe86e2b65625b2d4f3cfd4af8f6cb1037edc650c742e7999",
      "b6a3f8191fafc7622fb1e3c083e2c925b5cbe12756211680fbb935cfb26a181a",
      "218ae8222555edb391646fcae92639be367f4941e457c7f8d9938cbea73a0b34"
    ]
  },
  {
    "topic": "Photography and memories",
    "ids": [
      "36b8bf48d40cffc19a9d7f7fb51dd25c1fb197cab0cdadc7df5003db609a09f3",
      "da9bbc90e428550112de103ad3ce889e55ca8f246ce9fc6a02c6dfeb8f25ea15",
      "8501a9f800a1d2e8c2e5392e7cd887d9f95b6badb346dbf3e5b502909be46239"
    ]
  },
  {
    "topic": "Science and discovery",
    "ids": [
      "9f2fd21566587a65e02cf5f18d9b55fef5f0321d60909656933207df6151938a",
      "d8bbc21a9ab6ba5fc5fe4217f09a3052b8294af218e5280731e5c39cdecb17ad",
      "2024894236887a527636ca303ccb8274121ee2c6f10042fef204ef3c6e733f39"
    ]
  }
];
export async function speakingScenarios(v:string) {
  const available = await rows<{id:string;part:number}>(sql`
    select id,part from prompts p where v=${v} and skill='speaking' and ready
      and case when part=2 then length(trim(cue))>0 else cardinality(questions)>=3 end
      and not exists(select from catalog_edits where state='published' and entity=p.id)
  `);
  const parts=new Map(available.map(p=>[p.id,p.part]));
  return scenarios.filter(s=>s.ids.every((id,i)=>parts.get(id)===i+1));
}
