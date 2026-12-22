import { rows, sql } from "../../../packages/database";

// Editorial practice pairings. No source-linked examination claim.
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
