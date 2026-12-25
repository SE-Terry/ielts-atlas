-- both ways: the release before works with this too (deploy/switch.sh reads this line). It only adds tables.
-- Word look-up: the full Open English WordNet (CC BY 4.0), for words that Simple English Wiktionary does not have.
create table wordnet_meanings(like simple_meanings including all);
create table wordnet_forms(like simple_forms including all);
