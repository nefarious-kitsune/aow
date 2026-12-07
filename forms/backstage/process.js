import url from 'url';
import path from 'path';
import fs from 'fs';
import * as yaml from 'js-yaml';

import {TroopsData, HeroData} from './data.js';
import {getHash} from './hash-table.js';

const currDir = path.dirname(url.fileURLToPath(import.meta.url));

const readTextFile = (...p) =>
  fs.readFileSync(path.join(...p), {encoding: 'utf8'});

const templates = {
  attack: readTextFile(currDir, 'templates', 'attack.txt'),
  defense: readTextFile(currDir, 'templates', 'defense.txt'),
  '301': readTextFile(currDir, 'templates', '301.txt'),
  '302': readTextFile(currDir, 'templates', '302.txt'),
  '303': readTextFile(currDir, 'templates', '303.txt'),
  '304': readTextFile(currDir, 'templates', '304.txt'),
  '305': readTextFile(currDir, 'templates', '305.txt'),
  '351': readTextFile(currDir, 'templates', '351.txt'),
  '352': readTextFile(currDir, 'templates', '352.txt'),
  '801': readTextFile(currDir, 'templates', '801.txt'),
};

const getUnitId = (id) => ((id>999)?Math.floor(id/100):id);

const sourceFiles =
  fs
    .readdirSync(currDir, {withFileTypes: true})
    .filter((entry) => (
      (!entry.name.startsWith('--')) &&
      (!entry.name.startsWith('__')) &&
      (entry.isFile()) &&
      (path.extname(entry.name) == '.yaml') &&
      (Number.isInteger(parseInt(entry.name.slice(0, 7))))
    ))
    .map((entry) => entry.name);

async function processSources() {
  for (let i = 0; i < sourceFiles.length; i++) {
    const isString = (s) => ((typeof s === 'string') && (s.length > 0));

    try {
      const fName = sourceFiles[i];
      const fPath = path.join(currDir, fName);
      const fBaseName = fName.slice(0, -'.yaml'.length);

      const yamlSrc = yaml.load(readTextFile(fPath));

      const formationId =
        (typeof yamlSrc.id === 'number')?
        yamlSrc.id:
        parseInt(fBaseName.slice(0, 7));

      const formationHash =
        isString(yamlSrc.hash)?
        yamlSrc.hash:
        getHash(formationId);

      const formationAlias =
        isString(yamlSrc.alias)?
        yamlSrc.alias:
        undefined;

      const formCategory = Math.floor(formationId/10000);
      const isArenaForm = (formCategory < 300);
      const isDefenseForm = (isArenaForm && (yamlSrc.type !== 'attack'));
      // const isHHFormation = ((formCategory >= 300) && (formCategory < 400));
      // const isIWFormation = ((formCategory >= 400) && (formCategory < 500));
      const is8KFormation = ((formCategory >= 800) && (formCategory < 900));

      let formationType = undefined;
      if (isArenaForm) {
        formationType = isDefenseForm?'defense':'attack';
      }

      let formationHero = '';
      let formationHeroPosition = '';
      let formationTroopSats = '';
      let formationCode = '';

      const formCounters =
        isString(yamlSrc.counters)?
        yamlSrc.counters.trim():
        '';

      const dcMessageLink =
        isString(yamlSrc['message-link'])?
        yamlSrc['message-link']:
        '';

      const {troopLayout, heroLayout} = JSON.parse(atob(yamlSrc.code));
      const sanitizedFormation = {
        GameMode: 0,
        troopLayout: {},
        heroLayout: {},
        armyLayout: null,
      };

      // Reset troop count
      TroopsData.forEach((troop)=>troop.count = 0);

      const layoutGrid = [
        Array(7).fill(null), Array(7).fill(null), Array(7).fill(null),
        Array(7).fill(null), Array(7).fill(null), Array(7).fill(null),
        Array(7).fill(null)
      ];

      for (let row = 0; row <= 6; row++) {
        for (let col = 0; col <= 6; col++) {
          const key = (row * 10 + col).toString();
          if (typeof troopLayout[key] === 'number') {
            const unitId = getUnitId(troopLayout[key]);
            TroopsData.find((troop)=>troop.id===unitId).count++;
            layoutGrid[row][col] = unitId;
            sanitizedFormation.troopLayout[key] = unitId;
          }
        }
      }

      formationTroopSats = TroopsData
        .filter((troop)=>(troop.count>0))
        .sort((a, b) => b.count - a.count)
        .map((troop) => troop.count + ' ' + troop.abbr)
        .join(' + ');

      if (isArenaForm) {
        let symmetry = 0;
        for (let row = 0; row <= 6; row++) {
          for (let col = 0; col < 3; col++) {
            if (layoutGrid[row][col] === layoutGrid[row][6-col]) symmetry++;
          }
        }
        if (symmetry < 21) {
          if (symmetry < 5) {
            formationTroopSats = `(Asymmetric) ${formationTroopSats}`;
          } else {
            symmetry = Math.round(100 * (21 - symmetry) / 21);
            formationTroopSats =
              `(${symmetry}% asymmetric) ${formationTroopSats}`;
          }
        }
      }

      let heroId = 0;
      if (typeof heroLayout['0'] === 'number') { // Back
        heroId = getUnitId(heroLayout['0']);
        sanitizedFormation.heroLayout['0'] = heroId;
        formationHeroPosition = 'B';
      } else if (typeof heroLayout['1'] === 'number') { // Left
        heroId = getUnitId(heroLayout['1']);
        sanitizedFormation.heroLayout['1'] = heroId;
        formationHeroPosition = 'L'; // Left
      } else if (typeof heroLayout['2'] === 'number') { // Right
        heroId = getUnitId(heroLayout['2']);
        sanitizedFormation.heroLayout['2'] = heroId;
        formationHeroPosition = 'R'; // Right
      }

      if (heroId !== 0) {
        const hero = HeroData.find((h) => h.id === heroId);
        formationHero = hero?hero.name:`Hero ${heroId}`;
      }

      formationCode = btoa(JSON.stringify(sanitizedFormation));

      fs.writeFileSync(
        path.join(currDir, '../code', `${formationHash}.txt`),
        formationCode
      );

      let messageTemplate = '';
      if (templates[formCategory.toString()]) {
        messageTemplate = templates[formCategory.toString()];
      } else if (isDefenseForm) {
        messageTemplate = templates.defense;
      } else {
        messageTemplate = templates.attack;
      };

      const msg = messageTemplate
        .replaceAll('{{TROOP STATS}}', formationTroopSats)
        .replaceAll(
          '{{HERO NAME}}',
          `${formationHero} (${formationHeroPosition})`
        )
        .replaceAll('{{FORM ID}}', formationId)
        .replaceAll(
          '{{FORM ALIAS}}',
          (formationAlias)?` (${formationAlias})`:''
        )
        .replaceAll('{{HASH}}', formationHash)
        .replaceAll('{{COUNTERS}}', formCounters.replaceAll('\n', '\\n'),
        );

      fs.writeFileSync(
        path.join(currDir, '../msg', `${formationId}.json`),
        msg
      );

      fs.writeFileSync(
        path.join(currDir, '../msg', `${formationId}.yaml`),
        yaml.dump({
          id: formationId,
          hash: formationHash,
          type: formationType,
          hero: formationHero,
          'hero-position': formationHeroPosition,
          'troop-stats': formationTroopSats,
          'counters': formCounters,
          'message-link': dcMessageLink,
          code: formationCode,
        }),
      );

      fs.renameSync(fPath, path.join(currDir, 'form-archived', fName));
      

    } catch (e) {
      console.log(e);
    }
  }
}

processSources();
