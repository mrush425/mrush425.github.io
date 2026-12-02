import React from 'react';
import LeagueNavBar from '../../Navigation/LeagueNavBar';
import Achievements from '../Troll Pages/Achievements';
import LeagueProps from './LeagueProps';

const LeagueAchievements: React.FC<LeagueProps> = ({ data }) => (
  <div>
    <LeagueNavBar data={data} />
    <Achievements leagueWide leagueData={data} />
  </div>
);

export default LeagueAchievements;
