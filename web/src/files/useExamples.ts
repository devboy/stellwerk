import { messageOf } from '../loading/parts.ts';
import { useEffect, useRef } from 'react';
import { backend } from '../backend';
import { useAsked } from '../share/link/useAsked';
import type { Feature, Workbench } from '../workbench/api';
import { addExample } from './exampleList';

/** Opens an example by its name: one that is chosen from the list, or that a link asks for. */
export function useExamples(workbench: Workbench, features: readonly Feature[]): (name: string) => Promise<void> {
  const opener = features.find(feature => feature.opensExample)?.opensExample,
    latest = useRef({ workbench, opener });
  latest.current = { workbench, opener };
  const adding = useRef(false);
  const choose = async (name: string) => {
    if (adding.current) return;
    adding.current = true;
    const { notify } = latest.current.workbench;
    try {
      const { examples } = await backend().loadExamples(),
        example = examples.find(item => item.name === name);
      if (!example) return notify({ text: 'There is no example of that name' });
      await addExample(
        wanted => backend().loadExample({ name: wanted }),
        name,
        file => latest.current.opener!(file, example.title),
      );
    } catch (cause) {
      notify({ text: messageOf(cause), tone: 'problem' });
    } finally {
      adding.current = false;
    }
  };

  const [asked, done] = useAsked(),
    wanted = asked && 'example' in asked ? asked.example : null,
    ready = !!opener;
  useEffect(() => {
    if (!wanted || !ready) return;
    done();
    void choose(wanted);
  }, [wanted, ready]);
  return choose;
}
