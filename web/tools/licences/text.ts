import { apacheText, fonts, goPackages, npmPackages, ownLicence, studio, type Part } from './parts.ts';

const REPOSITORY = 'https://github.com/devboy/stellwerk';
const RULE = '='.repeat(72);

const section = ({ name, texts }: Part) => `${RULE}\n${name}\n${RULE}\n\n${texts.join('\n\n')}`;

export function sourceAndLicences() {
  const others = [...fonts(), ...studio(), ...npmPackages(), ...goPackages()];
  const commit = process.env.GITHUB_SHA;
  return `Stellwerk: source and licences

Stellwerk, its drawings and its module data are free software under the GNU
Affero General Public License, version 3 or later, without any warranty.

The source of this version: ${REPOSITORY}${commit ? `/tree/${commit}` : ''}

Parts made by others keep their own licences, given below. Names of makers
and modules belong to their owners.

${[...others, ...apacheText(others), { name: 'GNU Affero General Public License, version 3', texts: [ownLicence()] }].map(section).join('\n\n')}
`;
}
