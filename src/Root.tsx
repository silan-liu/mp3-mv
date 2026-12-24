import React from 'react';
import { Composition, staticFile } from 'remotion';
import { getAudioData } from '@remotion/media-utils';
import { VinylMvPlayer, type VinylMvPlayerProps } from './compositions/VinylMvPlayer';
import { SONGS } from './generated/songs';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      {SONGS.map((song) => (
        <Composition
          key={song.compositionId}
          id={song.compositionId}
          component={VinylMvPlayer}
          width={1080}
          height={1920}
          fps={song.fps}
          durationInFrames={Math.max(1, Math.round(song.durationInSeconds * song.fps))}
          defaultProps={{ song }}
          calculateMetadata={async ({ props }: { props: VinylMvPlayerProps }) => {
            const current = props.song;
            if (current.hasAudio && current.audioFile) {
              try {
                const audioData = await getAudioData(staticFile(current.audioFile));
                return {
                  fps: current.fps,
                  durationInFrames: Math.max(
                    1,
                    Math.ceil(audioData.durationInSeconds * current.fps),
                  ),
                };
              } catch {
                // 音频读取失败时回退至 track.json 中的默认时长
              }
            }
            return {
              fps: current.fps,
              durationInFrames: Math.max(
                1,
                Math.round(current.durationInSeconds * current.fps),
              ),
            };
          }}
        />
      ))}
    </>
  );
};
